/**
 * The accounts the app and the role run on, as first seeded. After that they
 * are data: Settings → Accounts is where a chair edits, adds or retires one,
 * and each handover's checklist is built from the live list.
 *
 * `seedKey` matches the key the account's item carried in the old per-term
 * checklist, so progress recorded there carries over.
 *
 * Why the app's own accounts are handed over by hand: automating it would mean
 * this app holding a credential able to change IAM, billing and repository
 * ownership — a far more dangerous secret than anything else it holds.
 */
import { driveUrl, findDoc } from "@/lib/reference/documents";

export type AccountSeed = {
  seedKey: string;
  name: string;
  purpose: string;
  kind: "APP" | "ROLE";
  url: string | null;
  notes?: string;
  handoverSteps?: string[];
  handoverWarning?: string;
};

export const ACCOUNT_SEEDS: AccountSeed[] = [
  {
    seedKey: "google-cloud",
    name: "Google Cloud project",
    purpose: "Sign-in and the Drive sync. Without an Owner who is still here, sign-in breaks and nobody can repair it from inside the app.",
    kind: "APP",
    url: "https://console.cloud.google.com/iam-admin/iam",
    handoverSteps: ["Add the incoming chair as project Owner.", "Confirm they can open the OAuth client."],
    handoverWarning: "This is the one that strands everyone.",
  },
  {
    seedKey: "neon",
    name: "Neon database",
    purpose: "Everything the app knows.",
    kind: "APP",
    url: "https://console.neon.tech",
    handoverSteps: ["Transfer the project to the incoming chair, or add them to it.", "Take a backup first (Settings → Backup)."],
  },
  {
    seedKey: "github",
    name: "GitHub repository",
    purpose: "The code. Vercel deploys from it.",
    kind: "APP",
    url: "https://github.com/<owner>/social-os/settings",
    handoverSteps: [
      "Settings → General → Danger Zone → Transfer ownership, to the incoming chair's own GitHub account.",
      "They accept from the email GitHub sends. Nobody commits to it until the Vercel move is done.",
    ],
  },
  {
    /*
     * A redeploy, not a transfer: on Vercel's free Hobby plan a project cannot
     * move between people, so the incoming chair imports the repository into
     * their own account. The key stays "vercel" so recorded progress holds.
     */
    seedKey: "vercel",
    name: "Vercel project",
    purpose: "Where the app is deployed, its address, its environment variables and its crons.",
    kind: "APP",
    url: "https://github.com/<owner>/social-os/blob/main/docs/vercel-handover.md",
    notes: "On the free plan a Vercel project cannot be transferred between people, so the incoming chair deploys their own copy and takes over the address.",
    handoverWarning:
      "Parts B and C on the same day, in order: it keeps the address your-app.vercel.app, so Home Screen apps and sign-in keep working, and every step until the old project is deleted can be undone. No secret passes between the chairs.",
    handoverSteps: [
      "Part A, outgoing chair: backup; the incoming chair made Owner of Google Cloud, added to Neon, and given the GitHub repository. Nothing else is sent.",
      "Part B, incoming chair: make every value himself, import the repository as a new Vercel project named social-os-new, and check health, sign-in and the crons.",
      "Part C, both: the outgoing chair removes your-app.vercel.app from his project; the incoming chair adds it, sets NEXTAUTH_URL and redeploys; once the checks pass, the outgoing chair deletes his project in the same sitting.",
    ],
  },
  {
    /*
     * A role, not a person: the holder is the account's owner, set in Settings
     * → Accounts, so it can pass to any brother. Each handover asks the
     * incoming chair to confirm or remove them.
     */
    seedKey: "steward",
    name: "Technical steward",
    purpose:
      "A second person who can repair the app when the Social Chair cannot. Holds a second Owner on the Google Cloud project, member access on Neon, collaborator access on the GitHub repository, and Viewer in the app. The holder is the owner named here.",
    kind: "APP",
    url: null,
    handoverWarning: "Every account holding this access uses two-step verification: the steward's Google, Neon and GitHub accounts, and the Social Chair's.",
    handoverSteps: [
      "To keep the steward: confirm they have two-step verification on, a second Owner on Google Cloud, member access on Neon, collaborator access on the GitHub repository, and Viewer in the app.",
      "To remove them: take them off Google Cloud, Neon, GitHub and Settings → Access, and name the new holder here, or none.",
    ],
  },
  {
    seedKey: "drive",
    name: "Social Chair Drive folder",
    purpose: "The Manual, the beverage analysis, The Greens, the guest list sheet and the equipment and stock reports. The folder is the specification.",
    kind: "APP",
    url: "https://drive.google.com/drive/folders/YOUR_DRIVE_ID",
    handoverSteps: ["Transfer ownership of the folder to the incoming chair."],
  },
  {
    seedKey: "service-account",
    name: "Drive sync service account",
    purpose: "Reads the Drive folder for the app. If it loses Viewer, the Reference section quietly serves an old Manual and the staleness banner is the only signal.",
    kind: "APP",
    url: "https://console.cloud.google.com/iam-admin/serviceaccounts",
    handoverSteps: ["Confirm it still has Viewer on the folder after the transfer.", "Confirm GOOGLE_SERVICE_ACCOUNT_KEY is set in the new deployment."],
  },
  {
    seedKey: "instagram",
    name: "Instagram",
    purpose: "The party account: flyers, stories, the DMs that fill the list. Its link is the profile: the leaderboard reads the handle from it to leave the chapter's own account out.",
    kind: "ROLE",
    url: "https://www.instagram.com/yourchapterevents",
    handoverSteps: ["Change the password and the recovery email and phone to the incoming chair's.", "Log out every other session."],
  },
  {
    seedKey: "etransfer-email",
    name: "Chapter e-transfer email",
    purpose: "Where ticket e-transfers land.",
    kind: "ROLE",
    url: null,
    handoverSteps: ["Change the password and recovery details.", "Confirm autodeposit still points at the chapter account."],
  },
  {
    seedKey: "forms",
    name: "Google Forms",
    purpose: "The guest list forms, and the sheet they fill.",
    kind: "ROLE",
    url: "https://docs.google.com/forms",
    handoverSteps: ["Transfer ownership of each form and its response sheet, or add the incoming chair as an editor."],
  },
  {
    seedKey: "workspace",
    name: "Chapter workspace",
    purpose: "The shared notes and docs workspace the role writes to.",
    kind: "ROLE",
    url: null,
    handoverSteps: ["Invite the incoming chair as a full member.", "Move any page only the outgoing chair can see."],
  },
  {
    seedKey: "the-greens",
    name: "The Greens",
    purpose: "The AP password list in Drive. New names reach the app for approval under Settings → The Greens.",
    kind: "ROLE",
    url: driveUrl(findDoc("greens")!.driveFileId),
    handoverSteps: ["Comes with the Drive folder. Confirm the incoming chair can edit it."],
  },
  {
    seedKey: "craft-cellars",
    name: "Spirits Direct",
    purpose: "The Grain spirit case order, delivered.",
    kind: "ROLE",
    url: "https://spirits-direct.example",
    handoverSteps: ["Share the login, or have the incoming chair open their own account before the first T−14."],
  },
];
