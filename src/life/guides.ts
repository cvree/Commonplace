import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, type MessageActionRowComponentBuilder } from "discord.js";
import { utcOffset } from "../time.js";
import { parseBirthday } from "./ui.js";
import type { LifeSystem } from "./systems.js";
import { MORE_GUIDES } from "./guides-more.js";

/**
 * Step-by-step setup walkthroughs. Tapping "Set up" on a check-in opens one of these, privately.
 * Each screen is one small job with Back / Done, next / Finish later. Some screens fork ("iPhone or Android?"),
 * and some ask for details in a form ("type your bills"), which Dodo saves and uses (reminders, lists).
 * Systems without a hand-written guide get one built from their steps, one step per screen.
 */

/** A form Dodo can show inside a walkthrough. The bot saves what's typed. */
export type Ask = "birthdays" | "bills" | "focus-time" | "bedtime" | "life-dinner" | "inner-circle" | "date-ideas" | "remind-daily" | "packing-extras";

export interface GuideStep {
  title: string;
  /** Plain instructions. A line holding {bills}, {inner} or {dates} is filled with what the person typed (or dropped). */
  lines: string[];
  links?: { label: string; url: string }[];
  ask?: Ask;
  /** A fork. Only on the last of `steps`; picking one continues with `paths[id]`, then `after`. */
  choose?: { id: string; label: string; emoji: string }[];
}

export interface Guide {
  steps: GuideStep[];
  paths?: Record<string, GuideStep[]>;
  after?: GuideStep[];
}

const PHONES = [
  { id: "iphone", label: "iPhone", emoji: "🍎" },
  { id: "android", label: "Android", emoji: "🤖" },
];

const HAND_WRITTEN: Record<string, Guide> = {
  "birthday-reminders": {
    steps: [
      {
        title: "Add the birthdays you know",
        lines: ["Tap **✍️ Add birthdays** and type one per line, like `Mom - March 3`.", "Start with family, your partner and close friends. You can add more any time."],
        ask: "birthdays",
      },
      {
        title: "Find the ones you don't know",
        lines: [
          "Check your phone contacts, Facebook's birthdays page, or old texts.",
          "Or just ask: \"Hey, when's your birthday? I'm putting it in my calendar.\"",
          "Found more? Tap **✍️ Add birthdays** again.",
        ],
        ask: "birthdays",
      },
      {
        title: "Gift ideas (optional)",
        lines: ["When someone mentions something they'd love, post it anywhere: \"Mom would love a pottery class\".", "I file it under their name and show it with their birthday reminder."],
      },
      {
        title: "You're set",
        lines: ["I'll ping you 7 days before each birthday, and again on the day.", "See everyone with `/birthdays`. Every 3 months I'll ask if anyone's missing."],
      },
    ],
  },

  "password-manager": {
    steps: [
      {
        title: "Pick your password manager",
        lines: ["It's one app that remembers every password, so you only remember one.", "Which fits you best?"],
        choose: [
          { id: "apple", label: "iPhone / Mac", emoji: "🍎" },
          { id: "bitwarden", label: "Bitwarden (free, any device)", emoji: "🛡️" },
          { id: "google", label: "Android / Chrome", emoji: "🤖" },
        ],
      },
    ],
    paths: {
      apple: [
        {
          title: "Open Passwords",
          lines: [
            "On an iPhone with iOS 18 or newer, open the **Passwords** app (swipe down on the home screen and search for it).",
            "Older iPhone: Settings → **Passwords**.",
            "On a Mac: open the **Passwords** app, or System Settings → Passwords.",
          ],
        },
        {
          title: "Turn on AutoFill",
          lines: ["Settings → **General** → **AutoFill & Passwords** → turn on **AutoFill Passwords and Passkeys**.", "Now your iPhone offers to save every password you type, and fills it in next time."],
        },
      ],
      bitwarden: [
        {
          title: "Install it",
          lines: ["Download Bitwarden on your phone and your computer (button below). It's free.", "On your computer, also add the Bitwarden browser extension."],
          links: [{ label: "Get Bitwarden", url: "https://bitwarden.com/download/" }],
        },
        {
          title: "Make your master password",
          lines: [
            "This is the one password you remember. Make it long: 4 random words, like `maple-rocket-sunday-piano`.",
            "Write it on paper and keep it somewhere safe at home. If you forget it, nobody can reset it.",
          ],
        },
        {
          title: "Turn on AutoFill",
          lines: ["iPhone: Settings → **General** → **AutoFill & Passwords** → turn on **Bitwarden**.", "Android: open Settings, search **autofill**, and pick **Bitwarden**."],
        },
      ],
      google: [
        {
          title: "Open Google Password Manager",
          lines: [
            "It's built into Android and Chrome, and tied to your Google account.",
            "Android: open Settings and search **Password Manager**.",
            "Computer: Chrome → **⋮** menu → **Passwords and autofill** → **Google Password Manager**.",
          ],
          links: [{ label: "Open it on the web", url: "https://passwords.google.com/" }],
        },
        {
          title: "Turn on AutoFill",
          lines: ["Android: open Settings, search **autofill**, and choose **Google**.", "Chrome: in Google Password Manager settings, turn on **Offer to save passwords**."],
        },
      ],
    },
    after: [
      {
        title: "Save your 10 most-used logins",
        lines: [
          "Log in to each one and tap **Save** when it asks:",
          "☐ Email ☐ Bank ☐ Phone carrier ☐ Amazon ☐ Apple or Google account",
          "☐ Work or school ☐ Instagram ☐ Streaming ☐ Health portal ☐ Utilities",
          "Weak or reused password? Let the app make a new strong one while you're there.",
        ],
      },
      {
        title: "Turn on two-step login",
        lines: ["For your email and your bank, turn on two-step login (also called 2FA).", "It's usually in Settings → **Security** → **Two-step verification**.", "It stops people even if they get your password."],
      },
      { title: "One last rule", lines: ["Never post passwords in Discord or texts. Share them through the password app instead."] },
    ],
  },

  "focus-blocker": {
    steps: [{ title: "Where do you get distracted most?", lines: ["We'll set up blocking there first. You can do the others later."], choose: [...PHONES, { id: "computer", label: "Computer", emoji: "💻" }] }],
    paths: {
      iphone: [
        {
          title: "Make a Work Focus",
          lines: [
            "Settings → **Focus** → tap **+** → **Work**.",
            "Under **Allowed Notifications**, keep only the people and apps that truly matter.",
            "Optional: **Customize Screens** and pick a home screen without social apps.",
          ],
        },
        { title: "Make it turn on by itself", lines: ["In your Work Focus, tap **Add Schedule** → **Time**.", "Set your best hours, like 9 to 11am on weekdays."] },
      ],
      android: [
        {
          title: "Set up Focus mode",
          lines: [
            "Settings → **Digital Wellbeing & parental controls** → **Focus mode**.",
            "Pick the apps that distract you most, then tap **Set a schedule** for your best hours.",
            "Samsung: Settings → **Modes and Routines** → add a **Work** mode instead.",
          ],
        },
      ],
      computer: [
        {
          title: "Block sites while you work",
          lines: ["Install the free **LeechBlock NG** add-on for Chrome or Firefox (button below).", "List the sites that pull you in (YouTube, Reddit, Instagram...).", "Set them to be blocked during your focus hours."],
          links: [{ label: "Get LeechBlock", url: "https://www.proginosko.com/leechblock/" }],
        },
      ],
    },
    after: [
      {
        title: "Pick your focus time",
        lines: ["Tell me when focus time starts and I'll ping you every weekday so you remember to start.", "Tap **✍️ Set my focus time**."],
        ask: "focus-time",
      },
      { title: "How to use it", lines: ["When I ping you, put your phone face down and do your most important task first.", "Check off 🛡️ Focus Blocker on your morning check-in when the block is done."] },
    ],
  },

  "inbox-cleanup": {
    steps: [{ title: "Which email do you use?", lines: ["Do this part on a computer if you can. It's much faster."], choose: [{ id: "gmail", label: "Gmail", emoji: "📧" }, { id: "outlook", label: "Outlook", emoji: "📨" }, { id: "other", label: "Something else", emoji: "✉️" }] }],
    paths: {
      gmail: [
        {
          title: "Archive the old stuff",
          lines: [
            "Open Gmail and search: `in:inbox older_than:30d`",
            "Tick the box at the top to select all, then click **Select all conversations that match this search**.",
            "Click **Archive**. Nothing is deleted. It's all still searchable.",
          ],
          links: [{ label: "Open Gmail", url: "https://mail.google.com/" }],
        },
        { title: "Unsubscribe from 10 senders", lines: ["Search `unsubscribe` to find newsletters.", "Open one you never read and click **Unsubscribe** next to the sender's name.", "Do 10. It takes about 5 minutes."] },
        {
          title: "Keep receipts out of your inbox",
          lines: ["Search for a sender you want out, like `from:amazon.com`.", "Click the sliders icon at the end of the search bar → **Create filter**.", "Tick **Skip the Inbox** and **Apply the label** \"Receipts\", then **Create filter**."],
        },
      ],
      outlook: [
        {
          title: "Archive the old stuff",
          lines: ["Open your Inbox. Click the first email older than 30 days, scroll to the bottom, and Shift-click the last one.", "Click **Archive**. Nothing is deleted."],
          links: [{ label: "Open Outlook", url: "https://outlook.live.com/" }],
        },
        { title: "Unsubscribe from 10 senders", lines: ["Open a newsletter you never read. Outlook shows an **Unsubscribe** link at the top. Do 10."] },
        { title: "Sweep the regulars", lines: ["Right-click a newsletter → **Sweep** → move all messages from this sender to a folder, and future ones too."] },
      ],
      other: [
        { title: "Archive the old stuff", lines: ["Sort your inbox by date, select everything older than 30 days, and archive it (or move it to a folder called \"Old\")."] },
        { title: "Unsubscribe from 10 senders", lines: ["Open newsletters you never read and tap **Unsubscribe**, usually at the very bottom."] },
        { title: "Make a rule", lines: ["In your mail settings, look for **Rules** or **Filters** and send receipts and newsletters to their own folder."] },
      ],
    },
    after: [{ title: "Keep it at zero", lines: ["From now on, for each email: do it if it takes 2 minutes, add it to your to-do list, or archive it."] }],
  },

  "automated-savings": {
    steps: [
      { title: "Know your payday", lines: ["Look at your last paycheck and note the day it lands in your account.", "The rest happens in your bank app."] },
      { title: "Have a savings account", lines: ["No savings account yet? In your bank app look for **Open account** → **Savings**.", "Tip: online banks' \"high-yield\" savings pay much more interest. Pick one with no fees."] },
      {
        title: "Set the automatic transfer",
        lines: ["In your bank app: **Transfers** → **Recurring** (or **Schedule a transfer**).", "From checking to savings, the day after payday, repeating every paycheck.", "Start small, even $20. You can raise it later."],
      },
      { title: "Give it a name", lines: ["Rename the savings account after what it's for, like \"Emergency fund\" or \"Japan trip\". It's easier not to spend it."] },
    ],
  },

  "bill-autopay": {
    steps: [
      { title: "List your bills", lines: ["Tap **✍️ List my bills** and type each one with the day it's due, like `Rent - 1st`.", "Check last month's bank statement for anything that comes every month."], ask: "bills" },
      {
        title: "Turn on autopay for each",
        lines: ["{bills}", "Log in to each company's website or app → **Billing** or **Payments** → **AutoPay**.", "Pick your checking account and **full amount**."],
      },
      { title: "Keep a cushion", lines: ["Leave a little extra in checking (one month of bills is ideal) so autopay never bounces.", "Turn on low-balance alerts in your bank app."] },
    ],
  },

  "health-appointments": {
    steps: [
      { title: "Find your doctors", lines: ["Log in to your insurance website or app and search for in-network doctors near you.", "You need three: a regular doctor (primary care), a dentist, and an eye doctor."] },
      {
        title: "Book them in one sitting",
        lines: ["Call or book online. You can say: \"Hi, I'd like to book a yearly physical. I'm a new patient.\"", "Dentist: a cleaning every 6 months. Eyes: an exam every year or two."],
      },
      { title: "Put them on the calendar", lines: ["Post each one in Discord, like \"dentist March 4 at 2pm\". I'll remind you before it and offer to add it to your calendar."] },
    ],
  },

  "sleep-lock": {
    steps: [{ title: "Which phone do you have?", lines: ["We'll set a bedtime that locks the fun apps."], choose: PHONES }],
    paths: {
      iphone: [
        { title: "Set a sleep schedule", lines: ["Open the **Health** app → **Sleep** → **Set Up Sleep** (or **Full Schedule & Options**).", "Pick your bedtime and wake time. Keep them the same on weekends."] },
        { title: "Lock apps at bedtime", lines: ["Settings → **Screen Time** → **Downtime** → turn on **Scheduled**.", "Start it 30 minutes before bedtime."] },
      ],
      android: [
        {
          title: "Turn on Bedtime mode",
          lines: ["Settings → **Digital Wellbeing & parental controls** → **Bedtime mode**.", "Set your bedtime and wake time, and turn on grayscale and Do Not Disturb for bedtime."],
        },
      ],
    },
    after: [
      { title: "Want a nudge?", lines: ["Tell me your bedtime and I'll ping you 30 minutes before, every night.", "Tap **✍️ Set my bedtime**."], ask: "bedtime" },
      { title: "Charge it outside the bedroom", lines: ["Put the charger in the kitchen or hallway. A cheap alarm clock does the waking up."] },
    ],
  },

  grayscale: {
    steps: [{ title: "Which phone do you have?", lines: [], choose: PHONES }],
    paths: {
      iphone: [
        { title: "Turn on grayscale", lines: ["Settings → **Accessibility** → **Display & Text Size** → **Color Filters** → turn it on and pick **Grayscale**."] },
        { title: "Make it one tap", lines: ["Settings → **Accessibility** → **Accessibility Shortcut** → tick **Color Filters**.", "Now triple-click the side button to switch color on and off."] },
      ],
      android: [
        {
          title: "Turn on grayscale",
          lines: ["Open Settings and type **grayscale** in the search bar.", "On most phones it's under Accessibility → **Color correction**, or Digital Wellbeing → **Bedtime mode**."],
        },
      ],
    },
    after: [{ title: "Try it for a week", lines: ["Keep it grey for 7 days. Switch color on only for photos or maps."] }],
  },

  "life-dinner": {
    steps: [
      { title: "Pick a night", lines: ["Choose a day each month that works for you both.", "Tap **✍️ Pick the night** and I'll remind you that morning, every month."], ask: "life-dinner" },
      { title: "The three questions", lines: ["1. What's going well?", "2. What's hard right now?", "3. What do we want next month?", "Keep it relaxed: good food, phones away."] },
      { title: "Save what you decide", lines: ["After dinner, post your answers in #us or #goals so you can look back."] },
    ],
  },

  "inner-circle": {
    steps: [
      { title: "Name your inner circle", lines: ["The 5 to 10 people who matter most.", "Tap **✍️ List my people**, one name per line."], ask: "inner-circle" },
      { title: "Message one now", lines: ["{inner}", "Pick the one you've talked to least and send a quick text: \"Thinking of you. How's everything?\""] },
      { title: "Every month", lines: ["On the 15th I'll bring this up again so you can check in with anyone you've missed.", "Post what's new with them so you remember next time."] },
    ],
  },

  "date-night-menu": {
    steps: [
      {
        title: "Write your menu",
        lines: [
          "Tap **✍️ Add date ideas**, one per line. Aim for 10: some free, some at home, some out, and one adventure.",
          "Stuck? Picnic, cook something new together, board games, sunset walk, a class, a concert, mini golf, a day trip.",
        ],
        ask: "date-ideas",
      },
      { title: "Your menu", lines: ["{dates}", "Next date night, pick from this list. No more \"what do you want to do?\""] },
    ],
  },

  "calendar-scheduling": {
    steps: [
      { title: "Connect your calendar", lines: ["Type `/calendar connect` in any channel and follow the steps. It takes a minute.", "Then I can add plans you mention straight to your Google Calendar."] },
      { title: "If it has a time, it goes on", lines: ["Workouts, focus time, calls, chores. Anything with a time goes on the calendar."] },
      { title: "Let me add things", lines: ["Mention a plan in Discord (\"dinner with Sam Friday 7pm\") and tap **Add to Google Calendar** when I offer it."] },
    ],
  },

  "text-shortcuts": {
    steps: [{ title: "Which phone do you have?", lines: [], choose: PHONES }],
    paths: {
      iphone: [{ title: "Open Text Replacement", lines: ["Settings → **General** → **Keyboard** → **Text Replacement** → tap **+**."] }],
      android: [{ title: "Open your dictionary", lines: ["On the Gboard keyboard, tap the ⚙️ gear → **Dictionary** → **Personal dictionary** → your language → **+**."] }],
    },
    after: [
      {
        title: "Add these first",
        lines: ["`@@` → your email", "`addr` → your home address", "`ph#` → your phone number", "Then 3 replies you type a lot, like `omw` → On my way!"],
      },
    ],
  },

  "identity-protection": {
    steps: [
      {
        title: "Freeze your credit at all 3 bureaus",
        lines: [
          "It's free and takes about 10 minutes each. While it's frozen, nobody can open a card or loan in your name.",
          "Make an account at each one (buttons below) and tap **Freeze**. Save each login in your password manager.",
        ],
        links: [
          { label: "Equifax", url: "https://www.equifax.com/personal/credit-report-services/credit-freeze/" },
          { label: "Experian", url: "https://www.experian.com/freeze/center.html" },
          { label: "TransUnion", url: "https://www.transunion.com/credit-freeze" },
        ],
      },
      { title: "Lock your accounts", lines: ["Turn on two-step login for email, bank, and your phone carrier.", "Ask your phone carrier for a **port-out PIN** so nobody can steal your number."] },
      { title: "Need credit later?", lines: ["Applying for a loan or an apartment? Unfreeze for a few days on the bureau's site, then freeze again."] },
    ],
  },

  "credit-check": {
    steps: [
      { title: "Get your free reports", lines: ["Use annualcreditreport.com. It's the official free site, and you can check all 3 bureaus for free every week."], links: [{ label: "Open the free site", url: "https://www.annualcreditreport.com/" }] },
      { title: "Look for anything strange", lines: ["Accounts you don't recognize, addresses you never lived at, or late payments you didn't make."] },
      { title: "Fix mistakes", lines: ["Dispute anything wrong on that bureau's website. It's free."] },
    ],
  },

  "emergency-kit": {
    steps: [
      {
        title: "Gather the basics",
        lines: ["Water (a gallon per person per day, for 3 days), snacks that keep, a flashlight, batteries, a power bank, a first-aid kit, and a week of meds."],
        links: [{ label: "Full checklist", url: "https://www.ready.gov/kit" }],
      },
      { title: "Pack the papers", lines: ["Copies of IDs and insurance cards in a zip bag, plus some cash in small bills."] },
      { title: "Pick a spot", lines: ["One bin or backpack in a closet near the door. Tell everyone at home where it is."] },
    ],
  },

  "reputation-radar": {
    steps: [
      { title: "Search yourself", lines: ["Open a private browser window and search your full name, then your name plus your city.", "Look at the first two pages, and the Images tab."] },
      { title: "Set a Google Alert", lines: ["Open Google Alerts, type your name in quotes (like `\"Sam Lee\"`), and click **Create Alert**."], links: [{ label: "Google Alerts", url: "https://www.google.com/alerts" }] },
      { title: "Clean up", lines: ["Delete or make private any old profiles you don't use anymore."] },
    ],
  },

  "docs-vault": {
    steps: [
      { title: "Pick one safe place", lines: ["Your password manager (most can store files), or a folder in iCloud Drive or Google Drive with two-step login on."] },
      {
        title: "Scan these",
        lines: [
          "☐ Driver's license and passport ☐ Social Security card ☐ Insurance cards ☐ Last year's tax return ☐ Lease or deed ☐ Car title",
          "Scan with your phone: iPhone **Notes** → 📎 → **Scan Documents**. Android: **Google Drive** → **+** → **Scan**.",
          "Never post these in Discord.",
        ],
      },
      { title: "Check expiry dates", lines: ["Note when your ID and passport expire, then post a reminder a few months before, like \"remind me to renew my passport March 2028\"."] },
    ],
  },

  "information-diet": {
    steps: [
      { title: "Unfollow 20 accounts", lines: ["Open Instagram, TikTok, X or YouTube, go through who you follow, and unfollow anyone who leaves you feeling worse. Aim for 20."] },
      { title: "Pick 2 or 3 sources", lines: ["Choose a couple of news sources you trust, and get your news only from them."] },
      { title: "Mute news alerts", lines: ["iPhone: Settings → **Notifications** → turn off news apps.", "Android: Settings → **Notifications** → **App notifications** → turn off news apps."] },
    ],
  },

  "savings-autopilot": {
    steps: [
      { title: "Check for a match", lines: ["Ask HR or look on your benefits site: does your job match retirement savings (a 401k or similar)?", "If yes, put in at least enough to get the full match. It's free money."] },
      { title: "No plan at work?", lines: ["You can open a retirement account (an IRA) at a big low-cost company like Fidelity, Schwab or Vanguard, and set a monthly automatic deposit."] },
      { title: "Raise it each year", lines: ["Every year, or with each raise, bump it up by 1%."] },
    ],
  },

  "subscription-reset": {
    steps: [
      {
        title: "Find every subscription",
        lines: ["iPhone: Settings → tap your name → **Subscriptions**.", "Android: Play Store → your profile picture → **Payments & subscriptions** → **Subscriptions**.", "Then scan last month's bank and card statements for anything that repeats."],
      },
      { title: "Cancel what you didn't use", lines: ["Didn't use it last month? Cancel it. You can always come back."] },
      { title: "Post what you kept", lines: ["Post the ones you kept in #money with their prices, so I can show you next time."] },
    ],
  },
};

export const GUIDES: Record<string, Guide> = { ...HAND_WRITTEN, ...MORE_GUIDES };

/** Every system has a guide: hand-written, or one screen per step. */
export function guideFor(s: LifeSystem): Guide {
  return GUIDES[s.id] ?? { steps: s.steps.map((line, i) => ({ title: i === 0 ? s.what : "Next", lines: [line] })) };
}

/** The screens for one person's path. Before they pick at a fork, the path stops at the fork. */
export function guidePath(g: Guide, choice: string | null): GuideStep[] {
  const forks = g.steps.some((st) => st.choose);
  if (!forks) return [...g.steps, ...(g.after ?? [])];
  const branch = choice ? g.paths?.[choice] : undefined;
  return branch ? [...g.steps, ...branch, ...(g.after ?? [])] : g.steps;
}

/** Forms that only ask for a time of day: the walkthrough shows a one-tap time menu too ("HH:MM" values). */
export const TIME_PICKS: Partial<Record<Ask, string[]>> = {
  bedtime: ["21:00", "21:30", "22:00", "22:30", "23:00", "23:30", "00:00", "00:30", "01:00"],
  "focus-time": ["07:00", "07:30", "08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "13:00", "14:00"],
  "remind-daily": ["06:00", "07:00", "08:00", "09:00", "10:00", "11:00", "12:00", "12:30", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00"],
};

function pickLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export const ASK_LABEL: Record<Ask, string> = {
  birthdays: "Add birthdays",
  bills: "List my bills",
  "focus-time": "Set my focus time",
  bedtime: "Set my bedtime",
  "life-dinner": "Pick the night",
  "inner-circle": "List my people",
  "date-ideas": "Add date ideas",
  "remind-daily": "Pick a reminder time",
  "packing-extras": "Add to my packing list",
};

/** One screen of a walkthrough: the text and its buttons. */
export function renderWalkthrough(
  s: LifeSystem,
  uid: string,
  step: number,
  choice: string | null,
  opts: { note?: string; vars?: Record<string, string> } = {},
): { content: string; components: ActionRowBuilder<MessageActionRowComponentBuilder>[] } {
  const g = guideFor(s);
  const path = guidePath(g, choice);
  const at = Math.max(0, Math.min(step, path.length - 1));
  const st = path[at]!;
  const forked = Boolean(st.choose);
  // The total isn't known until they pick at a fork, so don't promise a number.
  const total = forked && at === path.length - 1 ? "" : ` of ${path.length}`;
  const vars = opts.vars ?? {};
  const lines = st.lines
    .map((l) => l.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "\u0000"))
    .filter((l) => !l.includes("\u0000"));
  const content = [
    opts.note ? `${opts.note}\n` : "",
    `🧭 **Set up ${s.name}** · step ${at + 1}${total}`,
    `**${st.title}**`,
    ...lines,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 1990);

  const c = choice ?? "-";
  const id = (action: string, ...rest: (string | number)[]) => ["life", action, uid, s.id, ...rest].join(":");
  const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];
  const picks = st.ask ? TIME_PICKS[st.ask] : undefined;
  if (picks) {
    rows.push(
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(id("ts", at, c))
          .setPlaceholder(st.ask === "focus-time" ? "Pick a time (weekdays)" : "Pick a time")
          .addOptions(picks.map((p) => ({ label: pickLabel(p), value: p }))),
      ),
    );
  }
  if (st.choose) {
    rows.push(
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        st.choose.slice(0, 5).map((o) =>
          new ButtonBuilder()
            .setCustomId(id("gc", at, o.id))
            .setLabel(o.label)
            .setEmoji(o.emoji)
            .setStyle(choice === o.id ? ButtonStyle.Success : ButtonStyle.Primary),
        ),
      ),
    );
  }
  const extras: ButtonBuilder[] = [];
  if (st.ask) extras.push(new ButtonBuilder().setCustomId(id("ga", at, c)).setLabel(picks ? "Type a different time" : ASK_LABEL[st.ask]).setEmoji("✍️").setStyle(picks ? ButtonStyle.Secondary : ButtonStyle.Primary));
  for (const l of st.links ?? []) extras.push(new ButtonBuilder().setLabel(l.label).setURL(l.url).setStyle(ButtonStyle.Link));
  if (extras.length) rows.push(new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(extras.slice(0, 5)));

  const last = at === path.length - 1 && !forked;
  const nav = [
    new ButtonBuilder().setCustomId(id("gn", at - 1, c)).setLabel("Back").setEmoji("⬅️").setStyle(ButtonStyle.Secondary).setDisabled(at === 0),
    last
      ? new ButtonBuilder().setCustomId(id("gd", "fin")).setLabel("All set up").setEmoji("🎉").setStyle(ButtonStyle.Success)
      : new ButtonBuilder().setCustomId(id("gn", at + 1, c)).setLabel(forked ? "Pick one above" : "Done, next").setEmoji("✅").setStyle(ButtonStyle.Success).setDisabled(forked),
    new ButtonBuilder().setCustomId(id("gl", at, c)).setLabel("Finish later").setEmoji("⏸️").setStyle(ButtonStyle.Secondary),
  ];
  if (at === 0) nav.push(new ButtonBuilder().setCustomId(id("gd", "had")).setLabel("Already have this").setStyle(ButtonStyle.Secondary));
  rows.push(new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(nav));
  return { content, components: rows };
}

/** The form behind a ✍️ button. Its id carries where to come back to. */
export function askModal(ask: Ask, customId: string): ModalBuilder {
  const field = (id: string, label: string, placeholder: string, style: TextInputStyle, required = true, max = 1000) =>
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setStyle(style).setRequired(required).setMaxLength(max),
    );
  const m = new ModalBuilder().setCustomId(customId);
  switch (ask) {
    case "birthdays":
      return m.setTitle("Add birthdays").addComponents(field("text", "Name and date, one per line", "Mom - March 3\nSam - 7/14\nGrandpa - Oct 22", TextInputStyle.Paragraph));
    case "bills":
      return m.setTitle("Your monthly bills").addComponents(field("text", "Each bill and the day it's due", "Rent - 1st\nPhone - 15\nCar insurance - 22nd", TextInputStyle.Paragraph));
    case "focus-time":
      return m
        .setTitle("Your focus time")
        .addComponents(field("time", "What time should focus start?", "9am", TextInputStyle.Short, true, 20), field("days", "Which days? (weekdays or every day)", "weekdays", TextInputStyle.Short, false, 20));
    case "bedtime":
      return m.setTitle("Your bedtime").addComponents(field("time", "What time do you want to be in bed?", "11pm", TextInputStyle.Short, true, 20));
    case "life-dinner":
      return m
        .setTitle("Life Dinner night")
        .addComponents(field("day", "Day of the month (1 to 28)", "1", TextInputStyle.Short, true, 2), field("time", "What time?", "7pm", TextInputStyle.Short, false, 20));
    case "inner-circle":
      return m.setTitle("Your inner circle").addComponents(field("text", "Names, one per line", "Mom\nJordan\nPriya", TextInputStyle.Paragraph));
    case "remind-daily":
      return m.setTitle("Daily reminder").addComponents(field("time", "What time should I ping you?", "12:30pm", TextInputStyle.Short, true, 20));
    case "packing-extras":
      return m.setTitle("Your packing list").addComponents(field("text", "Things you always need, one per line", "Sunglasses\nContact lens case\nNight guard", TextInputStyle.Paragraph));
    case "date-ideas":
      return m.setTitle("Date night ideas").addComponents(field("text", "Ideas, one per line", "Picnic at the park\nCook ramen from scratch\nMini golf", TextInputStyle.Paragraph));
  }
}

// ───────────────────────── reading what people type ─────────────────────────

export function listLines(text: string, max = 40): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•*\-–]+/, "").trim())
    .filter(Boolean)
    .slice(0, max)
    .map((l) => l.slice(0, 100));
}

/** "7pm", "7:30 pm", "19:30", "9" → hour and minute. A bare number under 7 counts as pm (people mean 6pm, not 6am, for dinner and bed). */
export function parseTime(text: string, bareSmallIsPm = false): { hour: number; minute: number } | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "");
  if (t === "noon") return { hour: 12, minute: 0 };
  if (t === "midnight") return { hour: 0, minute: 0 };
  const m = t.match(/^(\d{1,2})(?::?(\d{2}))?(am|pm|a|p)?$/);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  const ap = m[3]?.[0];
  if (minute > 59 || hour > 23) return null;
  if (ap) {
    if (hour < 1 || hour > 12) return null;
    if (ap === "p" && hour !== 12) hour += 12;
    if (ap === "a" && hour === 12) hour = 0;
  } else if (bareSmallIsPm && hour >= 1 && hour < 7) {
    hour += 12;
  }
  return { hour, minute };
}

export function timeLabel(t: { hour: number; minute: number }): string {
  const h = t.hour % 12 || 12;
  return `${h}${t.minute ? `:${String(t.minute).padStart(2, "0")}` : ""}${t.hour < 12 ? "am" : "pm"}`;
}

/** "Mom - March 3", "Sam: 7/14", "Grandpa Oct 22" → names and dates, plus the lines that couldn't be read. */
export function parseBirthdayLines(text: string): { ok: { name: string; month: number; day: number }[]; bad: string[] } {
  const ok: { name: string; month: number; day: number }[] = [];
  const bad: string[] = [];
  for (const line of listLines(text)) {
    const clean = line.replace(/'s birthday is|\s+is\s+|\s+on\s+/i, " - ");
    const sep = clean.match(/^(.+?)\s*(?:[:,=]|\s[-–—]\s?|[-–—]\s)\s*(.+)$/);
    let name = sep?.[1]?.trim() ?? "";
    let when = sep ? parseBirthday(sep[2]!) : null;
    if (!when) {
      // No separator: the date is the tail ("Grandpa Oct 22", "Sam 7/14").
      const tail = clean.match(/^(.+?)\s+((?:[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?)|(?:\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9})|(?:\d{1,2}\s*[/.-]\s*\d{1,2}(?:\s*[/.-]\s*\d{2,4})?))$/i);
      if (tail) {
        name = tail[1]!.trim();
        when = parseBirthday(tail[2]!);
      }
    }
    name = name.replace(/[-–—:,\s]+$/, "").slice(0, 60);
    if (name && when) ok.push({ name, ...when });
    else bad.push(line);
  }
  return { ok, bad };
}

/** "Rent - 1st", "Phone 15", "Car insurance - 22nd" → bills with a due day (or none). */
export function parseBills(text: string): { name: string; day: number | null }[] {
  return listLines(text, 30).map((line) => {
    const m = line.match(/^(.*?)[\s\-–—:,]*(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s*$/i);
    const day = m ? Number(m[2]) : NaN;
    if (m && m[1]!.trim() && day >= 1 && day <= 31) return { name: m[1]!.replace(/[\s\-–—:,$\d.]+$/, "").trim() || m[1]!.trim(), day };
    return { name: line, day: null };
  });
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

export function billChecklist(bills: { name: string; day: number | null }[]): string {
  return bills.map((b) => `☐ ${b.name}${b.day ? ` (due the ${ordinal(b.day)})` : ""}`).join("\n");
}

// ───────────────────────── when to send a reminder ─────────────────────────

/** Epoch ms of a local wall-clock time in a time zone. */
export function localTime(timeZone: string, date: string, hour: number, minute: number): number {
  const noon = new Date(`${date}T12:00:00Z`);
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return Date.parse(`${date}T${hh}:${mm}:00${utcOffset(timeZone, noon)}`);
}

function plusDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The next time this local time comes around: today if it's still ahead, otherwise tomorrow (skipping weekends if asked). */
export function nextDaily(timeZone: string, today: string, now: number, hour: number, minute: number, weekdaysOnly = false): number {
  for (let i = 0; i < 8; i++) {
    const date = plusDays(today, i);
    const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (weekdaysOnly && (wd === 0 || wd === 6)) continue;
    const at = localTime(timeZone, date, hour, minute);
    if (at > now) return at;
  }
  return localTime(timeZone, plusDays(today, 1), hour, minute);
}

/** The next time a monthly day (1-28) at this local time comes around. */
export function nextMonthly(timeZone: string, today: string, now: number, day: number, hour: number, minute: number): number {
  const [y, m] = today.split("-").map(Number) as [number, number];
  for (let i = 0; i < 2; i++) {
    const dt = new Date(Date.UTC(y, m - 1 + i, day)).toISOString().slice(0, 10);
    const at = localTime(timeZone, dt, hour, minute);
    if (at > now) return at;
  }
  return localTime(timeZone, new Date(Date.UTC(y, m + 1, day)).toISOString().slice(0, 10), hour, minute);
}
