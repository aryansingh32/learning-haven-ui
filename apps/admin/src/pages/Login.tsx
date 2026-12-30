import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { logger } from '../lib/logger';

const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const { login } = useAuth();
    const navigate = useNavigate();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            await login({ email, password });
            navigate('/');
        } catch (err: any) {
            logger.error('Admin sign-in failed', err);
            // The API answers { error: string } or { error: { code, message } }; always show text.
            const apiError = err.response?.data?.error;
            const text = typeof apiError === 'string' ? apiError : apiError?.message;
            setError(err.response?.status === 429
                ? 'Too many sign-in attempts. Wait a few minutes and try again.'
                : text || err.message || 'Login failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div
            className="flex items-center justify-center min-h-screen relative overflow-hidden bg-background"
            style={{
                background:
                    'radial-gradient(ellipse 68% 58% at 16% 14%, rgba(242, 193, 78, 0.12), transparent 62%), radial-gradient(ellipse 62% 54% at 86% 22%, rgba(143, 180, 245, 0.16), transparent 64%), radial-gradient(ellipse 56% 50% at 54% 92%, rgba(107, 63, 160, 0.18), transparent 68%), #101226',
            }}
        >
            <div className="relative z-10 w-full max-w-md px-4 animate-fade-in">
                <div className="text-center mb-7">
                    <div className="relative w-12 h-12 rounded-xl bg-test border border-white/15 flex items-center justify-center mx-auto mb-4 shadow-md overflow-hidden">
                        <span className="font-display font-extrabold text-2xl text-white leading-none">F</span>
                        <span aria-hidden className="forge-spectrum-hairline absolute bottom-0 inset-x-0" />
                    </div>
                    <h1 className="font-display text-2xl font-bold text-foreground">Forge Admin</h1>
                    <p className="text-sm text-muted-foreground mt-1">Platform &amp; college control plane</p>
                </div>

                <Card className="overflow-hidden border border-border bg-card shadow-xl">
                    <div aria-hidden="true" className="forge-spectrum-hairline w-full" />
                    <CardContent className="p-7 sm:p-8">
                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="space-y-2">
                                <Label htmlFor="email" className="text-sm text-foreground">Email address</Label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="email"
                                        type="email"
                                        placeholder="admin@forge.dev"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        required
                                        className="pl-10 h-11 bg-background border-input text-foreground placeholder:text-muted-foreground"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="password" className="text-sm text-foreground">Password</Label>
                                <div className="relative flex items-center">
                                    <Lock className="absolute left-3 h-4 w-4 text-muted-foreground pointer-events-none" />
                                    <Input
                                        id="password"
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                        className="pl-10 pr-10 h-11 bg-background border-input text-foreground"
                                    />
                                    <button
                                        type="button"
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        aria-pressed={showPassword}
                                        onClick={() => setShowPassword((v) => !v)}
                                        className="absolute right-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                            </div>

                            {error && (
                                <div role="alert" className="text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded-lg p-3">
                                    {error}
                                </div>
                            )}

                            <Button
                                className="w-full h-11 font-semibold"
                                type="submit"
                                disabled={loading}
                            >
                                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {loading ? 'Signing in…' : 'Sign in'}
                            </Button>
                        </form>

                        <div className="mt-6 pt-4 border-t border-border text-center">
                            <p className="text-xs text-muted-foreground">
                                Internal Forge platform access · All administrative actions are audited
                            </p>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
};

export default Login;
