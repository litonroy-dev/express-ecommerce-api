const nodemailer = require("nodemailer");

let transporter;
const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465, // 465 = SSL, 587 = STARTTLS
      requireTLS: Number(process.env.SMTP_PORT) !== 465,
      // Fail fast: without these, a blocked port keeps the request waiting for minutes
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }
  return transporter;
};

// Sends through Brevo's HTTPS API. Needed on hosts that block SMTP ports
// (Render's free plan blocks 25, 465 and 587).
const sendWithBrevo = async ({ to, subject, text }) => {
  // EMAIL_FROM is either "Name <address>" or just the address
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER || "";
  const match = from.match(/^(.*)<(.+)>$/);
  const sender = match
    ? { name: match[1].trim() || undefined, email: match[2].trim() }
    : { email: from.trim() };

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ sender, to: [{ email: to }], subject, textContent: text }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Brevo error ${res.status}: ${await res.text()}`);
};

// Sends an email: Brevo if BREVO_API_KEY is set, otherwise SMTP. In development with no SMTP_HOST set, it only PRINTS the email
// in the terminal, so you can test forgot-password without an email account.
exports.sendEmail = async ({ to, subject, text }) => {
  if (process.env.BREVO_API_KEY) return sendWithBrevo({ to, subject, text });
  if (!process.env.SMTP_HOST) {
    console.log(`\n--- EMAIL (SMTP not configured, not sent) ---\nTo: ${to}\nSubject: ${subject}\n${text}\n---\n`);
    return;
  }
  await getTransporter().sendMail({
    from: process.env.EMAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
  });
};
