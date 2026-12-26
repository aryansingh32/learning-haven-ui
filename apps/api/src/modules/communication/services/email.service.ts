import { Resend } from 'resend';
import logger from '../../../config/logger';

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const from = process.env.RESEND_FROM_EMAIL || 'Learning Haven <noreply@learninghaven.com>';

async function sendEmail(payload: {
  to: string;
  subject: string;
  html: string;
}) {
  if (!resend) {
    logger.warn('RESEND_API_KEY missing, email skipped', { to: payload.to, subject: payload.subject });
    return;
  }

  await resend.emails.send({
    from,
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
  });
}

/** How email is set up (for the admin), without the key. */
export function emailStatus() {
  const key = process.env.RESEND_API_KEY ?? '';
  return {
    provider: 'Resend',
    configured: Boolean(resend),
    keyHint: key.length > 8 ? `••••${key.slice(-4)}` : key ? '••••' : '',
    from,
    fromIsDefault: !process.env.RESEND_FROM_EMAIL,
  };
}

/** Sends a short test message, reporting the provider's answer instead of throwing. */
export async function sendTestEmail(to: string): Promise<{ sent: boolean; message: string }> {
  if (!resend) return { sent: false, message: 'Email is not set up: RESEND_API_KEY is missing on the server.' };
  try {
    const { error } = (await resend.emails.send({
      from,
      to,
      subject: 'Forge test email',
      html: '<p>This is a test email from the Forge admin. If you can read it, email delivery works.</p>',
    })) as { error?: { message?: string } | null };
    if (error) return { sent: false, message: error.message ?? 'The email provider refused the message.' };
    return { sent: true, message: `Sent to ${to}` };
  } catch (error: any) {
    return { sent: false, message: error?.message ?? 'Sending failed' };
  }
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return escapeHtml(parsed.toString());
  } catch {
    return null;
  }
}

function cleanSubject(subject: string): string {
  return subject.replace(/[\r\n]+/g, ' ').trim();
}

export async function sendApprenticeshipWelcomeEmail(params: {
  to: string;
  name: string;
  programTitle: string;
  discordInviteLink?: string | null;
}) {
  const safeName = escapeHtml(params.name);
  const safeProgramTitle = escapeHtml(params.programTitle);
  const discordHref = safeHref(params.discordInviteLink);
  await sendEmail({
    to: params.to,
    subject: cleanSubject(`Welcome to ${params.programTitle}!`),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6;">
        <h2>Welcome, ${safeName}!</h2>
        <p>You're now enrolled in <strong>${safeProgramTitle}</strong>.</p>
        <p>Start by connecting your GitHub account and cloning your first project.</p>
        ${discordHref ? `<p><a href="${discordHref}">Join the community Discord</a></p>` : ''}
        <p>Good luck building.</p>
      </div>
    `,
  });
}

export async function sendProjectPassedEmail(params: {
  to: string;
  name: string;
  projectTitle: string;
  xpEarned: number;
  nextProjectTitle?: string | null;
}) {
  const safeName = escapeHtml(params.name);
  const safeProjectTitle = escapeHtml(params.projectTitle);
  const safeXp = escapeHtml(params.xpEarned);
  const safeNextTitle = params.nextProjectTitle ? escapeHtml(params.nextProjectTitle) : null;
  await sendEmail({
    to: params.to,
    subject: cleanSubject(`Project passed: ${params.projectTitle}`),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6;">
        <h2>${safeName}, your project passed.</h2>
        <p><strong>${safeProjectTitle}</strong> is verified. You earned <strong>${safeXp} XP</strong>.</p>
        ${safeNextTitle ? `<p>Next up: <strong>${safeNextTitle}</strong>.</p>` : ''}
      </div>
    `,
  });
}

export async function sendCertificateEmail(params: {
  to: string;
  name: string;
  programTitle: string;
  grade: string;
  verificationCode: string;
  certificateUrl: string;
  pdfUrl?: string | null;
}) {
  const safeName = escapeHtml(params.name);
  const safeProgramTitle = escapeHtml(params.programTitle);
  const safeGrade = escapeHtml(params.grade);
  const safeCode = escapeHtml(params.verificationCode);
  const certificateHref = safeHref(params.certificateUrl);
  const pdfHref = safeHref(params.pdfUrl);
  await sendEmail({
    to: params.to,
    subject: cleanSubject(`Your ${params.programTitle} certificate is ready`),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6;">
        <h2>Congratulations, ${safeName}!</h2>
        <p>You completed <strong>${safeProgramTitle}</strong> with a grade of <strong>${safeGrade}</strong>.</p>
        <p>Verification code: <strong>${safeCode}</strong></p>
        ${certificateHref ? `<p><a href="${certificateHref}">View certificate</a></p>` : ''}
        ${pdfHref ? `<p><a href="${pdfHref}">Download PDF</a></p>` : ''}
      </div>
    `,
  });
}
