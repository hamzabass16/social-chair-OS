/**
 * Who this deployment belongs to. Every name the app shows about the
 * organisation comes from here, so a chapter sets these once, in its
 * environment, and never edits code to rebrand.
 *
 * They are NEXT_PUBLIC_ variables because client components (the sidebar,
 * the sign-in page) show them too. None of them is a secret.
 */

function read(name: string, fallback: string) {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

/** The app's name, in the tab title, the Home Screen icon and the sidebar. */
export const APP_NAME = read("NEXT_PUBLIC_APP_NAME", "Social OS");

/** The organisation and chapter as members write them, e.g. "ΣΧ Example Chapter". */
export const CHAPTER_NAME = read("NEXT_PUBLIC_CHAPTER_NAME", "Your Chapter");

/**
 * The same name in plain Latin letters, for PDFs: jsPDF's built-in Helvetica
 * cannot draw Greek letters.
 */
export const CHAPTER_NAME_ASCII = read("NEXT_PUBLIC_CHAPTER_NAME_ASCII", CHAPTER_NAME);

/** The role the app is for. */
export const OPERATOR_ROLE = read("NEXT_PUBLIC_OPERATOR_ROLE", "Social Chair");

/**
 * An optional currency code printed after ticket prices, e.g. "CAD" gives
 * "$5 CAD". Blank prints "$5". The app reads either back the same way.
 */
export const CURRENCY_CODE = read("NEXT_PUBLIC_CURRENCY_CODE", "");

/** A ticket price as the Manual writes it: "$5", or "$5 CAD" with a code set. */
export function formatTicketPrice(amount: number) {
  return CURRENCY_CODE ? `$${amount} ${CURRENCY_CODE}` : `$${amount}`;
}

/** One line describing the app, for the manifest and the page description. */
export const APP_DESCRIPTION = `Operations console for the ${CHAPTER_NAME} ${OPERATOR_ROLE}.`;
