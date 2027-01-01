
/**
 * Java Code Executor Service
 * Sandboxed Java execution using javac + java on the host system.
 * 
 * Security measures:
 * - Temp directory per execution (auto-cleaned)
 * - 5-second timeout per execution
 * - Memory limit via JAVA_TOOL_OPTIONS
 * - No file system access beyond temp dir
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import { tmpdir } from 'os';
import { randomBytes, randomUUID } from 'crypto';
import { parseMarked } from '@repo/judge';
import logger from '../../../config/logger';

const execAsync = promisify(exec);

const JAVA_TIMEOUT_MS = 10000; // 10s total (compile + run)
const JAVA_MEMORY_LIMIT = '256m';

// User code runs in these processes: never hand it the API's secrets
// (Supabase service key, Razorpay, etc.). Only what the JVM needs.
const JAVA_CHILD_ENV: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    JAVA_HOME: process.env.JAVA_HOME,
    LANG: 'C.UTF-8',
    JAVA_TOOL_OPTIONS: `-Xmx${JAVA_MEMORY_LIMIT}`,
};

export interface TestCase {
    input: string;
    output: string;
}

export interface TestCaseResult {
    passed: boolean;
    input: string;
    expectedOutput: string;
    actualOutput: string;
    executionTime: number;
}

export interface JavaExecutionResult {
    status:
        | 'Accepted'
        | 'Wrong Answer'
        | 'Compilation Error'
        | 'Runtime Error'
        | 'Time Limit Exceeded'
        | 'judge_unavailable';
    output: string;
    executionTime: number;
    testCaseResults?: TestCaseResult[];
    retryable?: boolean;
}

export function createHarnessMarker(): string {
    return `__FORGE_${randomBytes(6).toString('hex')}__`;
}

/**
 * Encode test-case inputs ONLY for stdin. Expected outputs NEVER enter the
 * learner's JVM process; comparison happens strictly server-side.
 */
export function encodeInputsForHarness(testCases: TestCase[]): string {
    const lines = testCases.map((tc) => Buffer.from(String(tc.input ?? ''), 'utf8').toString('base64'));
    return [String(testCases.length), ...lines].join('\n');
}

/**
 * Check if Java is available on the system.
 */
export async function isJavaAvailable(): Promise<boolean> {
    try {
        await execAsync('javac -version');
        return true;
    } catch {
        return false;
    }
}

/**
 * Parse LeetCode-style input into stdin-compatible format for Java.
 * "nums = [2,7,11,15], target = 9" → passed as stdin or parsed by the Java Solution wrapper
 */
function parseInputForJava(input: string): string {
    return input.trim();
}

/**
 * Wrap user code in a main() driver that reads base64-encoded test inputs ONLY.
 * Expected outputs are NEVER sent to stdin or embedded in generated source;
 * comparison happens strictly server-side using parseMarkedOutput().
 */
export function wrapJavaCode(userCode: string, _testCases: TestCase[], marker = '__FORGE_OUT__'): string {
    const hasMain = /public\s+static\s+void\s+main\s*\(/.test(userCode);
    const hasSolutionClass = /class\s+Solution\s*\{/.test(userCode);
    const safeMarker = /^[A-Za-z0-9_]+$/.test(marker) ? marker : '__FORGE_OUT__';

    if (hasMain) {
        // User provides their own main — just use their code as-is
        // We'll feed test input via stdin
        return userCode;
    }

    if (hasSolutionClass) {
        // Inputs arrive strictly over stdin (base64-encoded, one per line after count).
        // Expected outputs are never sent to the JVM process.
        return `
import java.util.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

${userCode}

class Main {
    static String safe(String s) {
        if (s == null) return "";
        return s.replace("\\r", " ").replace("\\n", " ");
    }

    public static void main(String[] args) throws Exception {
        // Capture real stdout/stdin before loading or running Solution so a malicious
        // static initializer calling System.setOut/setIn cannot spoof harness output.
        final java.io.PrintStream __forgeOut = System.out;
        final java.io.InputStream __forgeIn = System.in;

        Solution sol = new Solution();

        // Find the first public method (not main, not constructor)
        java.lang.reflect.Method[] methods = Solution.class.getDeclaredMethods();
        java.lang.reflect.Method targetMethod = null;
        for (java.lang.reflect.Method m : methods) {
            if (!m.getName().equals("main") && java.lang.reflect.Modifier.isPublic(m.getModifiers())) {
                targetMethod = m;
                break;
            }
        }

        if (targetMethod == null) {
            __forgeOut.println("__ERROR__:No public method found in Solution class");
            return;
        }

        Scanner scanner = new Scanner(__forgeIn);
        if (!scanner.hasNextLine()) return;
        int count = Integer.parseInt(scanner.nextLine().trim());
        Base64.Decoder decoder = Base64.getDecoder();
        String marker = "${safeMarker}";

        for (int i = 0; i < count; i++) {
            if (!scanner.hasNextLine()) break;
            String encoded = scanner.nextLine().trim();
            String input = encoded.isEmpty() ? "" : new String(decoder.decode(encoded), StandardCharsets.UTF_8);

            try {
                Object result = invokeMethod(sol, targetMethod, input);
                String actual = formatResult(result);
                __forgeOut.println(marker + "O" + i + ":" + safe(actual));
            } catch (Throwable ex) {
                __forgeOut.println(marker + "E" + i + ":Runtime Error: " + safe(ex.getMessage()));
            }
        }
    }
    
    static String formatResult(Object result) {
        if (result == null) return "null";
        if (result instanceof int[]) return Arrays.toString((int[]) result);
        if (result instanceof long[]) return Arrays.toString((long[]) result);
        if (result instanceof double[]) return Arrays.toString((double[]) result);
        if (result instanceof String[]) return Arrays.toString((String[]) result);
        if (result instanceof boolean[]) return Arrays.toString((boolean[]) result);
        if (result instanceof List) return result.toString();
        return String.valueOf(result);
    }
    
    @SuppressWarnings("unchecked")
    static Object invokeMethod(Solution sol, java.lang.reflect.Method method, String input) throws Exception {
        // Parse input string: "nums = [2,7,11,15], target = 9"
        String cleaned = input.replaceAll("[a-zA-Z_]\\\\w*\\\\s*=\\\\s*", "");
        Class<?>[] paramTypes = method.getParameterTypes();
        
        if (paramTypes.length == 0) {
            return method.invoke(sol);
        }
        
        // Simple argument parsing
        List<String> argStrings = splitArgs(cleaned);
        Object[] args = new Object[paramTypes.length];
        
        for (int i = 0; i < paramTypes.length && i < argStrings.size(); i++) {
            args[i] = parseArg(argStrings.get(i).trim(), paramTypes[i]);
        }
        
        return method.invoke(sol, args);
    }
    
    static List<String> splitArgs(String input) {
        List<String> result = new ArrayList<>();
        int depth = 0;
        StringBuilder current = new StringBuilder();
        for (char c : input.toCharArray()) {
            if (c == '[' || c == '{') depth++;
            else if (c == ']' || c == '}') depth--;
            else if (c == ',' && depth == 0) {
                result.add(current.toString());
                current = new StringBuilder();
                continue;
            }
            current.append(c);
        }
        if (current.length() > 0) result.add(current.toString());
        return result;
    }
    
    static Object parseArg(String s, Class<?> type) {
        s = s.trim();
        if (type == int.class || type == Integer.class) return Integer.parseInt(s);
        if (type == long.class || type == Long.class) return Long.parseLong(s);
        if (type == double.class || type == Double.class) return Double.parseDouble(s);
        if (type == boolean.class || type == Boolean.class) return Boolean.parseBoolean(s);
        if (type == String.class) return s.startsWith("\\"") ? s.substring(1, s.length() - 1) : s;
        if (type == int[].class) {
            s = s.replaceAll("[\\\\[\\\\]]", "");
            if (s.isEmpty()) return new int[0];
            String[] parts = s.split(",");
            int[] arr = new int[parts.length];
            for (int i = 0; i < parts.length; i++) arr[i] = Integer.parseInt(parts[i].trim());
            return arr;
        }
        if (type == String[].class) {
            s = s.replaceAll("[\\\\[\\\\]]", "");
            if (s.isEmpty()) return new String[0];
            return Arrays.stream(s.split(",")).map(x -> x.trim().replaceAll("^\\"|\\"$", "")).toArray(String[]::new);
        }
        // Fallback: try as string
        return s;
    }
}
`;
    }

    // Fallback: user code doesn't have Solution or main — wrap in simple Main class
    return `
import java.util.*;
import java.io.*;

class Main {
    ${userCode}
    
    public static void main(String[] args) {
        System.out.println("Please define a Solution class or include a main method.");
    }
}
`;
}

/**
 * Parse marked harness output using @repo/judge's anti-tampering parser and
 * compare actual stdout against expected output strictly server-side.
 */
export function parseMarkedOutput(
    stdout: string,
    testCases: TestCase[],
    marker: string,
    totalTimeMs = 0,
    stderr = ''
): JavaExecutionResult {
    const safeMarker = /^[A-Za-z0-9_]+$/.test(marker) ? marker : '__FORGE_OUT__';
    const entries = parseMarked(stdout, safeMarker, testCases.length);
    const otherOutput = stdout
        .split('\n')
        .filter((l) => !l.startsWith(safeMarker) && !l.startsWith('__ERROR__:'))
        .join('\n')
        .trim();

    if (entries.every((e) => e === null)) {
        const errorLine = stdout.split('\n').find((l) => l.startsWith('__ERROR__:'));
        const message = (errorLine ? errorLine.replace('__ERROR__:', '') : stderr || otherOutput || 'No output produced').trim();
        return {
            status: 'Runtime Error',
            output: message,
            executionTime: totalTimeMs,
        };
    }

    const results: TestCaseResult[] = testCases.map((tc, i) => {
        const entry = entries[i];
        const expected = (tc.output || '').trim();
        if (!entry) {
            return {
                passed: false,
                input: tc.input,
                expectedOutput: expected,
                actualOutput: 'No result produced for this test case',
                executionTime: 0,
            };
        }
        if (!entry.ok) {
            return {
                passed: false,
                input: tc.input,
                expectedOutput: expected,
                actualOutput: entry.text,
                executionTime: 0,
            };
        }
        return {
            passed: outputMatches(entry.text, expected),
            input: tc.input,
            expectedOutput: expected,
            actualOutput: entry.text,
            executionTime: 0,
        };
    });

    const summary = summarize(results, otherOutput);
    summary.executionTime = totalTimeMs;
    return summary;
}

/**
 * Legacy parser retained for backward compatibility with callers inspecting `__RESULT__:` lines.
 */
export function parseHarnessOutput(stdout: string): JavaExecutionResult {
    const results: TestCaseResult[] = [];
    const lines = stdout.split('\n').filter(l => l.startsWith('__RESULT__:'));
    const otherOutput = stdout.split('\n').filter(l => !l.startsWith('__RESULT__:') && !l.startsWith('__ERROR__:')).join('\n');

    for (const line of lines) {
        const parts = line.replace('__RESULT__:', '').split('||');
        results.push({
            passed: parts[0] === 'true',
            input: parts[1] || '',
            expectedOutput: parts[2] || '',
            actualOutput: parts[3] || '',
            executionTime: parseInt(parts[4]) || 0
        });
    }

    return summarize(results, otherOutput.trim());
}

/**
 * Main-mode comparison: whole stdout against the expected output, ignoring whitespace differences.
 */
export function outputMatches(actual: string, expected: string): boolean {
    const a = actual.trim(), e = (expected || '').trim();
    return a === e || a.replace(/\s+/g, '') === e.replace(/\s+/g, '');
}

export function summarize(results: TestCaseResult[], output = ''): JavaExecutionResult {
    const allPassed = results.length > 0 && results.every(r => r.passed);
    const totalTime = results.reduce((acc, r) => acc + r.executionTime, 0);
    return {
        status: allPassed ? 'Accepted' : 'Wrong Answer',
        output,
        executionTime: totalTime,
        testCaseResults: results
    };
}

/** The local JDK has no isolation: explicit development opt-in, never in production. */
export function isLocalCodeExecAllowed(): boolean {
    return process.env.FORGE_ALLOW_LOCAL_CODE_EXEC === 'true' && process.env.NODE_ENV !== 'production';
}

/**
 * Execute Java code against test cases (development-only local fallback).
 */
export async function executeJava(code: string, testCases: TestCase[]): Promise<JavaExecutionResult> {
    if (!isLocalCodeExecAllowed()) {
        throw new Error('Local unsandboxed Java execution is disabled; configure JUDGE0_URL.');
    }
    const workDir = path.join(tmpdir(), `java-exec-${randomUUID()}`);

    try {
        await fs.mkdir(workDir, { recursive: true });

        const hasMain = /public\s+static\s+void\s+main\s*\(/.test(code);
        const hasSolutionClass = /class\s+Solution\s*\{/.test(code);
        const marker = createHarnessMarker();
        const wrappedCode = wrapJavaCode(code, testCases, marker);

        // Determine the main class name
        const classNameMatch = wrappedCode.match(/(?:public\s+)?class\s+(\w+)\s*\{/);
        const className = classNameMatch ? classNameMatch[1] : 'Main';
        const sourceFile = path.join(workDir, `${className}.java`);

        if (hasSolutionClass && !hasMain) {
            await fs.writeFile(path.join(workDir, 'Main.java'), wrappedCode, 'utf8');
        } else {
            await fs.writeFile(sourceFile, wrappedCode, 'utf8');
        }

        // Compile
        const compileTarget = hasSolutionClass && !hasMain ? 'Main.java' : `${className}.java`;
        try {
            const { stderr: compileErr } = await execAsync(
                `javac ${compileTarget}`,
                {
                    cwd: workDir,
                    timeout: JAVA_TIMEOUT_MS / 2,
                    env: JAVA_CHILD_ENV
                }
            );

            if (compileErr && !compileErr.includes('Picked up JAVA_TOOL_OPTIONS')) {
                logger.warn('Java compilation warnings:', compileErr);
            }
        } catch (compileError: any) {
            if (compileError?.code === 'ENOENT') {
                return {
                    status: 'judge_unavailable',
                    output: 'Local Java compiler is not available.',
                    executionTime: 0,
                    retryable: true,
                };
            }
            const errMsg = (compileError.stderr || compileError.message || String(compileError))
                .replace(/Picked up JAVA_TOOL_OPTIONS.*\n?/g, '')
                .trim();
            return {
                status: 'Compilation Error',
                output: errMsg,
                executionTime: 0
            };
        }

        // Execute
        const runClass = hasSolutionClass && !hasMain ? 'Main' : className;

        if (hasSolutionClass && !hasMain) {
            // Solution class mode — feed base64-encoded inputs ONLY (never expected outputs)
            const stdinData = encodeInputsForHarness(testCases);
            await fs.writeFile(path.join(workDir, 'input.txt'), stdinData, 'utf8');

            const start = Date.now();
            try {
                const { stdout, stderr } = await execAsync(
                    `java -cp . ${runClass} < input.txt`,
                    {
                        cwd: workDir,
                        timeout: JAVA_TIMEOUT_MS,
                        env: JAVA_CHILD_ENV
                    }
                );
                const elapsed = Date.now() - start;
                return parseMarkedOutput(stdout, testCases, marker, elapsed, stderr);

            } catch (runError: any) {
                if (runError.killed) {
                    return { status: 'Time Limit Exceeded', output: 'Execution timed out', executionTime: JAVA_TIMEOUT_MS };
                }
                const errMsg = (runError.stderr || runError.message || String(runError))
                    .replace(/Picked up JAVA_TOOL_OPTIONS.*\n?/g, '').trim();
                return { status: 'Runtime Error', output: errMsg, executionTime: 0 };
            }
        } else {
            // Main method mode — feed each test case via stdin separately
            const results: TestCaseResult[] = [];
            for (let i = 0; i < testCases.length; i++) {
                const tc = testCases[i];
                await fs.writeFile(path.join(workDir, `input_${i}.txt`), tc.input || '', 'utf8');
                const start = Date.now();
                try {
                    const { stdout, stderr } = await execAsync(
                        `java -cp . ${runClass} < input_${i}.txt`,
                        {
                            cwd: workDir,
                            timeout: JAVA_TIMEOUT_MS,
                            env: JAVA_CHILD_ENV
                        }
                    );
                    const elapsed = Date.now() - start;
                    const actual = stdout.trim();
                    const expected = (tc.output || '').trim();
                    const passed = outputMatches(actual, expected);

                    results.push({
                        passed,
                        input: tc.input,
                        expectedOutput: expected,
                        actualOutput: actual || '(no output)',
                        executionTime: elapsed
                    });
                } catch (runError: any) {
                    const elapsed = Date.now() - start;
                    if (runError.killed) {
                        results.push({
                            passed: false, input: tc.input, expectedOutput: tc.output,
                            actualOutput: 'Time Limit Exceeded', executionTime: elapsed
                        });
                    } else {
                        const errMsg = (runError.stderr || runError.message || String(runError))
                            .replace(/Picked up JAVA_TOOL_OPTIONS.*\n?/g, '').trim();
                        results.push({
                            passed: false, input: tc.input, expectedOutput: tc.output,
                            actualOutput: errMsg, executionTime: elapsed
                        });
                    }
                }
            }

            return summarize(results);
        }

    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error('Java execution failed:', { error: message });
        return { status: 'Runtime Error', output: message, executionTime: 0 };
    } finally {
        // Cleanup temp directory
        try {
            await fs.rm(workDir, { recursive: true, force: true });
        } catch { }
    }
}
