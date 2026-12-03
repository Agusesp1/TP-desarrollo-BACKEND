const nodemailer = require('nodemailer');

const SMTP_USER = process.env.SMTP_USER || process.env.ADMIN_EMAIL;
const SMTP_PASS = process.env.SMTP_PASS || process.env.ADMIN_PASSWORD;
const DEFAULT_FROM = process.env.EMAIL_FROM || SMTP_USER;
const DEFAULT_FROM_NAME = process.env.EMAIL_FROM_NAME || 'GymFit';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: SMTP_USER,
    pass: SMTP_PASS
  }
});

const parseSender = (fromValue) => {
  const defaultName = process.env.EMAIL_FROM_NAME || DEFAULT_FROM_NAME;
  const raw = (fromValue || process.env.EMAIL_FROM || DEFAULT_FROM || '').trim();
  const match = raw.match(/^(?:"?([^"]*)"?\s)?<([^>]+)>$/);
  if (match) {
    return {
      name: (match[1] || defaultName).trim(),
      email: match[2].trim()
    };
  }
  return {
    name: defaultName,
    email: raw
  };
};

const parseRecipients = (to) => {
  if (Array.isArray(to)) {
    return to
      .map((item) => (typeof item === 'string' ? { email: item.trim() } : item))
      .filter((item) => item && item.email);
  }
  if (typeof to === 'string') {
    return to
      .split(',')
      .map((email) => email.trim())
      .filter(Boolean)
      .map((email) => ({ email }));
  }
  return [];
};

const enviarMailBrevo = async ({ to, subject, html, text, from = DEFAULT_FROM }) => {
  const apiKey = process.env.BREVO_API_KEY;
  const sender = parseSender(from);
  const recipients = parseRecipients(to);

  if (!sender.email) {
    console.warn('⚠️ No se envió correo vía Brevo: EMAIL_FROM no configurada.');
    return { success: false, error: 'Remitente (EMAIL_FROM) no configurado para Brevo' };
  }

  if (recipients.length === 0) {
    return { success: false, error: 'Destinatario inválido' };
  }

  const payload = {
    sender,
    to: recipients,
    subject
  };

  if (html) payload.htmlContent = html;
  if (text) payload.textContent = text;

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorMsg = data.message || `Error HTTP ${response.status} en Brevo`;
    console.error('❌ Error Brevo:', errorMsg, data);
    return { success: false, error: errorMsg };
  }

  console.log('✅ Correo enviado vía Brevo:', data.messageId || data);
  return { success: true, data };
};

const enviarMail = async ({ to, subject, html, text, from = DEFAULT_FROM }) => {
  try {
    // Si está configurada la API Key de Brevo, enviar por HTTP (recomendado en Railway/cloud)
    if (process.env.BREVO_API_KEY) {
      return await enviarMailBrevo({ to, subject, html, text, from });
    }

    if (!SMTP_PASS) {
      console.warn('⚠️ No se envió correo: SMTP_PASS ni BREVO_API_KEY configuradas.');
      return { success: false, error: 'Servicio de correo no configurado' };
    }
    const info = await transporter.sendMail({ from, to, subject, text, html });
    console.log('✅ Correo enviado vía Nodemailer:', info.messageId);
    return { success: true, data: info };
  } catch (error) {
    console.error('❌ Error al enviar correo:', error);
    return { success: false, error: error.message || error };
  }
};

/**
 * Envía un correo de bienvenida a un user recién registrado.
 * @param {Object} user
 * @param {string} user.name
 * @param {string} user.email
 */
const enviarMailBienvenida = async ({ name, email }) => {
  const subject = '¡Bienvenido/a a GymFit!';
  const adminEmail = process.env.ADMIN_EMAIL || 'administraciongymfit@gmail.com';
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
      <h2 style="color: #4F46E5; text-align: center;">¡Hola, ${name}! 👋</h2>
      <p style="font-size: 16px; color: #333333;">
        Gracias por registrarte en nuestra plataforma. Estamos encantados de tenerte con nosotros.
      </p>
      <div style="background-color: #F3F4F6; padding: 15px; border-radius: 8px; margin: 20px 0;">
        <p style="margin: 0; font-size: 14px; color: #555555;">
          Tu cuenta ha sido creada exitosamente con el correo: <strong>${email}</strong>.
        </p>
      </div>
      <p style="font-size: 14px; color: #777777; text-align: center; margin-top: 30px;">
        Si tienes alguna duda, responde directamente a este correo o contáctanos a <a href="mailto:${adminEmail}">${adminEmail}</a>.
      </p>
    </div>
  `;

  return await enviarMail({
    to: email,
    subject,
    html
  });
};

/**
 * Envía un correo de consulta desde el formulario de contacto.
 * @param {Object} datos
 * @param {string} datos.name
 * @param {string} datos.email
 * @param {string} datos.asunto
 * @param {string} datos.message
 */
const enviarMailContacto = async ({ name, email, asunto, message }) => {
  const adminEmail = process.env.ADMIN_EMAIL || 'administraciongymfit@gmail.com';
  const subjectHeader = asunto ? `[Consulta Web] ${asunto}` : '[Consulta Web] Nuevo mensaje de contacto';
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
      <h2 style="color: #4F46E5; text-align: center;">📨 Nueva Consulta desde la Web</h2>
      <div style="background-color: #F9FAFB; padding: 15px; border-radius: 8px; margin: 20px 0;">
        <p style="margin: 0 0 10px 0;"><strong>Nombre:</strong> ${name}</p>
        <p style="margin: 0 0 10px 0;"><strong>Email de contacto:</strong> <a href="mailto:${email}">${email}</a></p>
        <p style="margin: 0 0 10px 0;"><strong>Asunto:</strong> ${asunto || 'Sin asunto'}</p>
      </div>
      <div style="border-left: 4px solid #4F46E5; padding-left: 15px; margin: 20px 0; color: #333333;">
        <p style="margin: 0; font-weight: bold;">Mensaje:</p>
        <p style="white-space: pre-wrap; margin-top: 5px;">${message}</p>
      </div>
      <p style="font-size: 12px; color: #888888; text-align: center; margin-top: 30px;">
        Este mensaje fue enviado desde el formulario de contacto de FitApp.
      </p>
    </div>
  `;

  return await enviarMail({
    to: adminEmail,
    subject: subjectHeader,
    html
  });
};

/**
 * Envía un correo de recuperación de contraseña.
 */
const enviarMailRecuperacionContrasena = async (email, token) => {
  const resetUrl = `${process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${token}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
      <h2 style="color: #4F46E5; text-align: center;">Recuperación de Contraseña 🔐</h2>
      <p style="font-size: 16px; color: #333333;">
        Hemos recibido una solicitud para restablecer tu contraseña. Haz clic en el siguiente enlace para continuar:
      </p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${resetUrl}" style="background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold;">
          Restablecer Contraseña
        </a>
      </div>
      <p style="font-size: 14px; color: #777777;">
        Si no solicitaste este cambio, puedes ignorar este correo. El enlace caducará en 1 hora.
      </p>
    </div>
  `;

  return await enviarMail({
    to: email,
    subject: 'Recuperación de Contraseña - GymFit',
    html
  });
};

/**
 * Envía un código de autenticación de dos factores.
 */
const enviarMail2FA = async (email, code) => {
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
      <h2 style="color: #4F46E5; text-align: center;">Código de Verificación 🔑</h2>
      <p style="font-size: 16px; color: #333333;">
        Estás intentando iniciar sesión. Ingresa el siguiente código de 6 dígitos para verificar tu cuenta:
      </p>
      <div style="text-align: center; margin: 30px 0;">
        <span style="font-size: 32px; font-weight: bold; letter-spacing: 5px; color: #111827; background-color: #F3F4F6; padding: 10px 20px; border-radius: 8px;">
          ${code}
        </span>
      </div>
      <p style="font-size: 14px; color: #777777;">
        Este código expirará en 10 minutos. Si no fuiste tú, por favor contacta a soporte.
      </p>
    </div>
  `;

  return await enviarMail({
    to: email,
    subject: 'Tu código de verificación - GymFit',
    html
  });
};


/**
 * Envía un correo de verificación de cuenta.
 */
const enviarMailVerificacion = async (email, token) => {
  const verifyUrl = `${process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173'}/verify-email?token=${token}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
      <h2 style="color: #4F46E5; text-align: center;">Verifica tu correo electrónico ✉️</h2>
      <p style="font-size: 16px; color: #333333;">
        Gracias por registrarte. Para poder iniciar sesión, necesitamos que verifiques tu cuenta haciendo clic en el siguiente enlace:
      </p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${verifyUrl}" style="background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold;">
          Verificar Cuenta
        </a>
      </div>
      <p style="font-size: 14px; color: #777777;">
        Si no solicitaste crear esta cuenta, puedes ignorar este correo.
      </p>
    </div>
  `;

  return await enviarMail({
    to: email,
    subject: 'Verifica tu cuenta - GymFit',
    html
  });
};

module.exports = {
  enviarMailVerificacion,
  enviarMail,
  enviarMailBienvenida,
  enviarMailContacto,
  enviarMailRecuperacionContrasena,
  enviarMail2FA
};

