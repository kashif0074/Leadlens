export const TRANSPARENT_PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);

// Filter out search engine crawlers and security scanners, but NEVER filter GoogleImageProxy or YahooMailProxy
// because all real human Gmail/Yahoo users have their images requested via GoogleImageProxy / YahooMailProxy.
export const BOT_UA_PATTERNS = [
  /Googlebot/i,
  /bingbot/i,
  /Baiduspider/i,
  /YandexBot/i,
  /facebookexternalhit/i,
  /Twitterbot/i,
  /LinkedInBot/i,
  /WhatsApp/i,
  /TelegramBot/i,
  /Slackbot/i,
  /Discordbot/i,
  /BarracudaCentral/i,
  /Proofpoint/i,
  /Symantec/i,
  /Mimecast/i,
  /TrendMicro/i,
  /FireEye/i,
  /SpamAssassin/i,
  /crawler/i,
  /spider/i,
];
