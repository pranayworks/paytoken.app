// The WhatsApp message a new client gets: their welcome link, their login email and their menu link.
export function welcomeMessage({ shopName, ownerName, email, link, menuUrl }) {
  return [
    `Welcome to Paytoken, ${ownerName || shopName}! 🎉`,
    "",
    `Your Paytoken account for ${shopName} is ready.`,
    "",
    `👉 Tap this link and set your password (works for 7 days):`,
    link,
    "",
    `📧 Your login email: ${email}`,
    `🍵 Your customer menu: ${menuUrl}`,
    "",
    "We'll set up your QR poster and show your staff how it works. WhatsApp or call us any time. 🙏",
  ].join("\n");
}
export const waTo = (phone, text) => `https://wa.me/${phone ? `91${phone}` : ""}?text=${encodeURIComponent(text)}`;
