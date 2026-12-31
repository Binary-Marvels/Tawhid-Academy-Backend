import "dotenv/config";

// Contact details shown in emails. Set these in .env to change them everywhere.
export const SUPPORT_EMAIL =
  process.env.SUPPORT_EMAIL || "support@tawhidacademy.co";
export const INVOICES_EMAIL =
  process.env.INVOICES_EMAIL || "invoices@tawhidacademy.co";
