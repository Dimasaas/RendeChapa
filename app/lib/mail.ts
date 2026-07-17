import nodemailer from "nodemailer";

type AccountMail = {
  to: string;
  name: string;
  actionUrl: string;
};

function transporter() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  if (!host || !user || !pass) return null;
  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 465),
    secure: (process.env.SMTP_SECURE || "true") === "true",
    auth: { user, pass },
  });
}

function template(title: string, message: string, button: string, actionUrl: string) {
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f2f3ef;font-family:Arial,sans-serif;color:#17241f"><div style="max-width:600px;margin:0 auto;padding:40px 20px"><div style="background:#fff;border:1px solid #dce2de;border-radius:14px;overflow:hidden"><div style="padding:22px 28px;background:#174634;color:#fff;font-size:21px;font-weight:800">RendeChapa</div><div style="padding:32px 28px"><h1 style="margin:0 0 14px;font-size:25px">${title}</h1><p style="margin:0 0 24px;color:#526058;line-height:1.6">${message}</p><a href="${actionUrl}" style="display:inline-block;padding:13px 20px;border-radius:7px;background:#e5a044;color:#2d210f;text-decoration:none;font-weight:800">${button}</a><p style="margin:28px 0 0;color:#7b857f;font-size:12px;line-height:1.5">Se você não solicitou esta ação, ignore este e-mail. O link é pessoal e expira automaticamente.</p></div></div></div></body></html>`;
}

async function send(to: string, subject: string, html: string) {
  const smtp = transporter();
  if (!smtp) return false;
  await smtp.sendMail({
    from: process.env.SMTP_FROM || `RendeChapa <${process.env.SMTP_USER}>`,
    to,
    subject,
    html,
  });
  return true;
}

export function sendVerificationEmail({ to, name, actionUrl }: AccountMail) {
  return send(to, "Confirme sua conta no RendeChapa", template("Confirme seu e-mail", `Olá, ${name}. Confirme seu endereço para ativar sua conta e acessar o RendeChapa.`, "Confirmar minha conta", actionUrl));
}

export function sendPasswordResetEmail({ to, name, actionUrl }: AccountMail) {
  return send(to, "Redefinição de senha do RendeChapa", template("Redefina sua senha", `Olá, ${name}. Recebemos uma solicitação para criar uma nova senha para sua conta.`, "Criar nova senha", actionUrl));
}

export function sendAccountInviteEmail({ to, name, actionUrl }: AccountMail) {
  return send(to, "Sua conta no RendeChapa foi criada", template("Bem-vindo ao RendeChapa", `Olá, ${name}. Uma conta foi criada para você. Defina sua senha para ativar o acesso à ferramenta.`, "Ativar minha conta", actionUrl));
}
