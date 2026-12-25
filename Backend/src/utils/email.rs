use std::time::Duration;

use lettre::{
    message::{Mailbox, MultiPart, SinglePart},
    transport::smtp::authentication::Credentials,
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
};

use crate::{config::SmtpConfig, error::AppError};

/// Sends a password-reset email via SMTP (STARTTLS on port 587 or SMTPS on 465)
/// using the configured sender (`diymattress1@gmail.com` by default).
pub async fn send_password_reset_email(
    smtp: &SmtpConfig,
    to_email: &str,
    to_name: &str,
    reset_url: &str,
) -> Result<(), AppError> {
    let from: Mailbox = format!("{} <{}>", smtp.from_name, smtp.from_email)
        .parse()
        .map_err(|e| AppError::Internal(format!("invalid SMTP from mailbox: {e}")))?;

    let to: Mailbox = to_email
        .parse()
        .map_err(|_| AppError::BadRequest("Invalid recipient email address".to_string()))?;

    let expires = smtp.reset_expires_minutes;
    let safe_name = escape_html(to_name);
    let safe_url = escape_html(reset_url);

    let text_body = format!(
        "DIY MATTRESS — Password Reset\n\n\
Hi {to_name},\n\n\
We received a request to reset your DIY Mattress account password.\n\n\
Reset your password using this single-use link (expires in {expires} minutes):\n\
{reset_url}\n\n\
Security tip: If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.\n\n\
— DIY Mattress\n\
https://diymattress.in"
    );

    let html_body = format!(
        r##"<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Reset your DIY Mattress password</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f1eb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#161513;-webkit-font-smoothing:antialiased;">
    <!-- Preheader preview text -->
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
      Reset your DIY Mattress password — this single-use link expires in {expires} minutes.
    </div>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f1eb;padding:40px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2dbd0;border-radius:20px;overflow:hidden;box-shadow:0 8px 28px rgba(22,21,19,0.06);">
            <!-- Accent top bar -->
            <tr>
              <td style="height:5px;background-color:#b85d35;font-size:0;line-height:0;">&nbsp;</td>
            </tr>

            <!-- Brand header -->
            <tr>
              <td style="padding:28px 36px 20px;border-bottom:1px solid #f0ebe2;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="vertical-align:middle;padding-right:10px;">
                      <span style="display:inline-block;width:12px;height:12px;border-radius:999px;background-color:#b85d35;"></span>
                    </td>
                    <td style="vertical-align:middle;font-size:16px;font-weight:800;letter-spacing:-0.02em;color:#161513;">
                      DIY Mattress
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Body -->
            <tr>
              <td style="padding:32px 36px 28px;">
                <p style="margin:0 0 14px;">
                  <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:#f3e4dc;color:#9f4c28;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
                    Security &middot; Password Reset
                  </span>
                </p>

                <h1 style="margin:0 0 14px;font-size:28px;font-weight:900;line-height:1.15;letter-spacing:-0.03em;color:#161513;">
                  Reset your password
                </h1>

                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#57534c;">
                  Hi <strong style="color:#161513;">{safe_name}</strong>, we received a request to reset the password for your DIY Mattress account. Click the button below to choose a new password.
                </p>

                <!-- CTA Button -->
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;">
                  <tr>
                    <td align="center" bgcolor="#161513" style="border-radius:999px;">
                      <a href="{safe_url}" target="_blank" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px;letter-spacing:0.01em;">
                        Reset Password &rarr;
                      </a>
                    </td>
                  </tr>
                </table>

                <!-- Expiry callout -->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;background-color:#fdf6f1;border:1px solid #efd8ca;border-radius:12px;">
                  <tr>
                    <td style="padding:14px 16px;font-size:13px;line-height:1.5;color:#6e3a21;">
                      <strong>&#9201; Expires in {expires} minutes:</strong> For your security, this link can only be used once. If it expires, simply request a new reset link from the login page.
                    </td>
                  </tr>
                </table>

                <!-- Fallback URL box -->
                <p style="margin:0 0 8px;font-size:12px;font-weight:600;color:#6c675e;text-transform:uppercase;letter-spacing:0.05em;">
                  Or copy &amp; paste this link
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f6f4ef;border:1px solid #e6e0d6;border-radius:10px;">
                  <tr>
                    <td style="padding:12px 14px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.5;word-break:break-all;">
                      <a href="{safe_url}" style="color:#9f4c28;text-decoration:underline;">{safe_url}</a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Security notice & footer -->
            <tr>
              <td style="padding:20px 36px 28px;background-color:#faf8f4;border-top:1px solid #eee8de;">
                <p style="margin:0 0 10px;font-size:13px;line-height:1.55;color:#6c675e;">
                  Didn&rsquo;t request this password reset? You can safely ignore this email &mdash; your account password will not be changed.
                </p>
                <p style="margin:0;font-size:12px;color:#948f85;">
                  &copy; 2026 DIY Mattress &middot; <a href="https://diymattress.in" style="color:#948f85;text-decoration:none;">diymattress.in</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"##
    );

    let email = Message::builder()
        .from(from)
        .to(to)
        .subject("Reset your DIY Mattress password")
        .multipart(
            MultiPart::alternative()
                .singlepart(SinglePart::plain(text_body))
                .singlepart(SinglePart::html(html_body)),
        )
        .map_err(|e| AppError::Internal(format!("failed to build reset email: {e}")))?;

    let creds = Credentials::new(smtp.username.clone(), smtp.app_password.clone());
    let builder = if smtp.port == 465 {
        AsyncSmtpTransport::<Tokio1Executor>::relay(&smtp.host)
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&smtp.host)
    }
    .map_err(|e| AppError::Internal(format!("failed to configure SMTP relay: {e}")))?;

    let mailer: AsyncSmtpTransport<Tokio1Executor> = builder
        .port(smtp.port)
        .timeout(Some(Duration::from_secs(15)))
        .credentials(creds)
        .build();

    mailer.send(email).await.map_err(|e| {
        AppError::Internal(format!(
            "failed to send SMTP email (host={}, port={}, username={}, app_password_len={}): {e}",
            smtp.host,
            smtp.port,
            smtp.username,
            smtp.app_password.len()
        ))
    })?;

    Ok(())
}

fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#x27;"),
            _ => out.push(ch),
        }
    }
    out
}
