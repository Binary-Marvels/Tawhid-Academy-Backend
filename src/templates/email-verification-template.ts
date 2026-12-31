import { SUPPORT_EMAIL } from "../constants/brand";
const emailVerificationTemplate = ({
  username,
  verificationLink,
  userEmail,
}: {
  username: string;
  verificationLink: string;
  userEmail?: string | null;
}) => {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Verify Your Login</title>

<link href="https://fonts.googleapis.com/css2?family=Chewy&display=swap" rel="stylesheet"/>
<link href="https://fonts.googleapis.com/css2?family=Lora:wght@400;700&display=swap" rel="stylesheet"/>
</head>

<body style="margin:0;padding:0;background:#f4f4f4;font-family:'Lora',serif;">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:auto;background:#ffffff;">

<tr>
<td>
<img
src="${process.env.BACKEND_BASEURL}/templateImage/mainImage.png"
style="width:100%;display:block;"
alt="Banner"/>
</td>
</tr>

<tr>
<td style="padding:30px;">

<h2 style="margin-top:0;color:#333;">
 Hi ${username},
</h2>

<p style="font-size:16px;line-height:1.8;color:#444;">
We received a request to sign in to your <strong>Tawhid Academy</strong> account.
</p>

<p style="font-size:16px;line-height:1.8;color:#444;">
To keep your account secure, administrative users are required to verify
their email address before completing the login process.
</p>

<p style="font-size:16px;line-height:1.8;color:#444;">
If this login request was made by you, click the button below.
</p>

<table width="100%" cellpadding="0" cellspacing="0">
<tr>
<td align="center" style="padding:25px 0;">
<a
href="${verificationLink}"
style="
background:#2ba3dc;
color:#fff;
text-decoration:none;
padding:14px 30px;
border-radius:8px;
font-size:16px;
font-weight:bold;
display:inline-block;">
Verify Login
</a>
</td>
</tr>
</table>

<hr style="border:none;border-top:1px solid #ddd;margin:30px 0;">

<h3 style="color:#333;">Why am I receiving this email?</h3>

<p style="font-size:15px;line-height:1.8;color:#444;">
Because your account has elevated permissions, email verification is required
before you can access the system.
</p>

<h3 style="color:#333;">Important</h3>
<ul style="line-height:1.9;color:#444;font-size:15px;">
<li>Never share this link with anyone.</li>
</ul>

<table width="100%" cellpadding="0" cellspacing="0"
style="background:#eef8ff;border-left:4px solid #2ba3dc;border-radius:6px;margin-top:20px;">
<tr>
<td style="padding:20px;">
<strong>Didn't request this login?</strong>

<p style="margin-bottom:0;line-height:1.7;">
If you didn't attempt to sign in, you can safely ignore this email.
No changes will be made to your account.
</p>
</td>
</tr>
</table>

<p style="margin-top:30px;font-size:16px;line-height:1.8;color:#444;">
If you continue to receive unexpected verification emails,
please contact our support team immediately.
</p>

<p style="font-size:16px;line-height:1.8;color:#444;">
Thank you,<br/>
<strong>Tawhid Academy Team</strong>
</p>

</td>
</tr>

<tr>
<td style="padding:10px;">
<table width="100%">
<tr>
<td align="center">
<img
src="${process.env.BACKEND_BASEURL}/templateImage/footerLogo.png"
style="height:70px;">
</td>
</tr>

<tr>
<td align="center" style="padding-top:10px;">

<div style="margin:5px 0;">
📞 <a href="tel:447480786660" style="color:#1a6991;text-decoration:none;">
+44-7480786660
</a>
</div>

<div style="margin:5px 0;">
📧 <a href="mailto:${SUPPORT_EMAIL}" style="color:#1a6991;text-decoration:none;">
${SUPPORT_EMAIL}
</a>
</div>

</td>
</tr>

<tr>
<td align="center" style="padding-top:15px;">

<h2 style="font-family:'Chewy',cursive;margin-bottom:8px;">
Together we can achieve more
</h2>

<a
href="${process.env.FRONTEND_BASEURL}/unsubscribe?email=${userEmail}"
style="font-size:14px;color:blue;">
Unsubscribe
</a>

&nbsp; | &nbsp;

<a
href="${process.env.FRONTEND_BASEURL}/terms-policies"
style="font-size:14px;color:blue;">
Terms & Policies
</a>

</td>
</tr>

</table>
</td>
</tr>

</table>

</body>
</html>`;
};

export { emailVerificationTemplate };
