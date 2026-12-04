const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstileWithCloudflare({ token, secret, remoteip }) {
  if (!token || !secret) {
    return { success: false, errorCodes: ["missing-input-response"] };
  }

  const body = new URLSearchParams({
    secret,
    response: token
  });
  if (remoteip) body.set("remoteip", remoteip);

  const response = await fetch(SITEVERIFY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });

  if (!response.ok) {
    return { success: false, errorCodes: ["siteverify-http-error"] };
  }

  const data = await response.json();
  return {
    success: Boolean(data.success),
    errorCodes: data["error-codes"] || []
  };
}

export async function verifyTurnstileToken(req, res, next) {
  try {
    const secret = (process.env.TURNSTILE_SECRET_KEY || "").trim();
    if (!secret) {
      if (process.env.NODE_ENV === "production") {
        return res.status(503).json({
          message: "CAPTCHA verification is not configured on the server"
        });
      }
      return next();
    }

    const token =
      req.body?.turnstileToken || req.body?.["cf-turnstile-response"] || "";

    if (!token || typeof token !== "string") {
      return res.status(400).json({
        message: "Please complete the security verification before submitting"
      });
    }

    const result = await verifyTurnstileWithCloudflare({
      token: token.trim(),
      secret,
      remoteip: req.ip
    });

    if (!result.success) {
      return res.status(400).json({
        message: "Security verification failed or expired. Please try again."
      });
    }

    return next();
  } catch (error) {
    return next(error);
  }
}
