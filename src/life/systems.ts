import type { AreaKey } from "../collections.js";

/**
 * The 52 life systems. Each is a small habit or one-time setup that makes life run itself.
 * Dodo nudges each one at its own rhythm, counts what you do, and shows the score on Sunday.
 */
export type Cadence = "daily" | "weekly" | "monthly" | "quarterly" | "seasonal" | "annually" | "once" | "ongoing" | "as-needed";

export interface LifeSystem {
  n: number;
  id: string;
  name: string;
  emoji: string;
  area: AreaKey;
  cadence: Cadence;
  /** Daily systems: which check-in they show up in. */
  slot?: "morning" | "evening";
  /** Weekly: day of the week (0 = Sunday). */
  weekday?: number;
  /** Monthly, quarterly, seasonal: day of the month. Annually: with `month` (1-12). */
  day?: number;
  month?: number;
  /** One plain line: what it is. */
  what: string;
  /** How to set it up or do it. Short, concrete steps. */
  steps: string[];
  /** Saving something in these collections counts as doing it. */
  feeds?: string[];
  /** Part of the 12-system starter set. */
  basic?: boolean;
}

export const SYSTEMS: LifeSystem[] = [
  {
    n: 1, id: "birthday-reminders", name: "Birthday Reminders", emoji: "🎂", area: "people", cadence: "quarterly", day: 3, basic: true,
    what: "Never miss a birthday. I keep everyone's date and remind you the day before and on the day.",
    steps: ["Tell me birthdays in plain words: \"Mom's birthday is March 3\" (or `/birthdays add`).", "I remind you 7 days before and on the day, with your gift ideas for them.", "Every 3 months, add anyone who's missing."],
  },
  {
    n: 2, id: "password-manager", name: "Password Manager", emoji: "🔑", area: "home", cadence: "once",
    what: "One app remembers every password, so you only remember one.",
    steps: ["Pick one: Apple Passwords (built into iPhone) or Bitwarden (free, works everywhere).", "Save your 10 most-used logins in it tonight.", "Turn on two-step login for email and bank.", "Never post passwords in Discord."],
  },
  {
    n: 3, id: "focus-blocker", name: "Focus Blocker", emoji: "🛡️", area: "work", cadence: "daily", slot: "morning",
    what: "Block distracting apps during your focus hours.",
    steps: ["iPhone: Settings → Focus → add a Work focus that hides social apps.", "Set it to turn on by itself during your best hours.", "Check it off when your focus block is done."],
  },
  {
    n: 4, id: "inbox-cleanup", name: "Inbox Cleanup", emoji: "📭", area: "work", cadence: "once",
    what: "Get email to zero once, then keep it there.",
    steps: ["Archive everything older than 30 days. It's still searchable.", "Unsubscribe from 10 senders you never read.", "Make a filter that skips the inbox for receipts and newsletters."],
  },
  {
    n: 5, id: "basic-budget", name: "Basic Budget", emoji: "📊", area: "money", cadence: "weekly", weekday: 0, basic: true,
    what: "A 10-minute weekly look at money in and money out.",
    steps: ["Pick 4 buckets: bills, food, fun, saving.", "Sundays, open your bank app and post totals in #money (\"food 120, fun 60\").", "I chart them so you see the trend."],
  },
  {
    n: 6, id: "automated-savings", name: "Automated Savings", emoji: "🐖", area: "money", cadence: "once",
    what: "Savings move on payday, before you can spend them.",
    steps: ["In your bank app, set an automatic transfer to savings the day after payday.", "Start small, even $20. Raise it later.", "Name the savings account after what it's for."],
  },
  {
    n: 7, id: "bill-autopay", name: "Bill Autopay", emoji: "🧾", area: "money", cadence: "once",
    what: "Every bill pays itself on time.",
    steps: ["Post each bill in #money: name, amount, due day.", "Turn on autopay for each one.", "Keep a small cushion in checking so autopay never bounces."],
  },
  {
    n: 8, id: "weekly-meal-plan", name: "Weekly Meal Plan", emoji: "🥘", area: "body", cadence: "weekly", weekday: 0, basic: true,
    what: "Pick the week's meals once, shop once.",
    steps: ["Sundays: pick 3-4 dinners from your saved recipes.", "Make one grocery list from them.", "Cook double so lunches are leftovers."],
  },
  {
    n: 9, id: "evening-routine", name: "Evening Routine", emoji: "🌙", area: "body", cadence: "daily", slot: "evening", basic: true,
    what: "The same few steps every night so tomorrow starts easy.",
    steps: ["Lay out tomorrow: clothes, bag, keys.", "Wash up and do your skin routine.", "Screens down, lights low, wind down."],
  },
  {
    n: 10, id: "health-appointments", name: "Health Appointments", emoji: "🩺", area: "body", cadence: "annually", month: 1, day: 10,
    what: "Book the yearly checkups in one sitting.",
    steps: ["Book a yearly physical, dentist cleanings, and an eye exam.", "Add a skin check if you have lots of moles or sun exposure.", "Post them here and I'll offer to add them to your calendar."],
  },
  {
    n: 11, id: "gift-ideas-list", name: "Gift Ideas List", emoji: "🎁", area: "people", cadence: "ongoing", basic: true, feeds: ["gifts", "tastes"],
    what: "Save gift ideas the moment you hear them.",
    steps: ["When someone mentions something they'd love, post it: \"Mom would love that pottery class\".", "I file it under their name in the gift list.", "Their birthday reminder shows your ideas."],
  },
  {
    n: 12, id: "packing-checklist", name: "Packing Checklist", emoji: "🧳", area: "home", cadence: "as-needed",
    what: "One packing list you reuse, so you never forget the charger.",
    steps: ["When you post a trip, I send the list.", "Or post \"packing list\" anytime.", "Forgot something last time? Post \"pack: sunglasses\" and it's on your list for good."],
  },
  {
    n: 13, id: "sleep-lock", name: "Sleep Lock System", emoji: "🔒", area: "body", cadence: "daily", slot: "evening",
    what: "A set bedtime, with the phone locked away.",
    steps: ["Pick a bedtime and wake time. Keep them on weekends too.", "iPhone: Screen Time → Downtime, 30 minutes before bed.", "Charge the phone outside the bedroom."],
  },
  {
    n: 14, id: "sleep-environment", name: "Sleep Environment", emoji: "🛏️", area: "body", cadence: "once",
    what: "Make the bedroom dark, cool and quiet.",
    steps: ["Block light: blackout curtains or an eye mask.", "Keep the room on the cool side.", "Earplugs or a fan for noise.", "Nothing work-related within sight of the bed."],
  },
  {
    n: 15, id: "daily-reset", name: "Daily Reset Block", emoji: "🔄", area: "body", cadence: "daily", slot: "morning",
    what: "A 15-minute pause mid-day to reset body and head.",
    steps: ["Put 15 minutes on your calendar around lunch.", "Walk, stretch, drink water. No phone.", "Check it off after."],
  },
  {
    n: 16, id: "minimum-workout", name: "Minimum Viable Workout", emoji: "🏃", area: "body", cadence: "daily", slot: "morning", basic: true,
    what: "The smallest workout you'll do even on bad days.",
    steps: ["Pick something under 10 minutes: 20 pushups and squats, or a brisk walk.", "Do it every day. More is a bonus.", "Check it off or post \"worked out 20 min\"."],
  },
  {
    n: 17, id: "hydration", name: "Hydration Autopilot", emoji: "💧", area: "body", cadence: "daily", slot: "morning", basic: true,
    what: "Drink water without having to think about it.",
    steps: ["Keep a full bottle wherever you sit.", "A glass of water with every meal.", "Post \"water 6 cups\" now and then and I'll chart it."],
  },
  {
    n: 18, id: "mood-playlist", name: "Mood Shift Playlist", emoji: "🎶", area: "heart", cadence: "as-needed", feeds: ["mood"],
    what: "Songs that reliably lift you, ready for a low day.",
    steps: ["Post songs that move you (in #mood or meaningful-songs).", "When you log a low mood (\"mood 3/10\"), I send your playlist.", "Make a real playlist from them in your music app."],
  },
  {
    n: 19, id: "grayscale", name: "Grayscale Mode", emoji: "🩶", area: "heart", cadence: "once",
    what: "A grey phone screen is far less tempting to scroll.",
    steps: ["iPhone: Settings → Accessibility → Display & Text Size → Color Filters → Grayscale.", "Settings → Accessibility → Accessibility Shortcut → Color Filters, so a triple-click switches it.", "Try it for a week."],
  },
  {
    n: 20, id: "beautiful-life-doc", name: "Beautiful Life Doc", emoji: "🌅", area: "heart", cadence: "ongoing", feeds: ["goals"],
    what: "A living page describing the life you want.",
    steps: ["Post what a great ordinary day looks like, in detail.", "Add to it whenever something inspires you.", "I bring it up in your quarterly review."],
  },
  {
    n: 21, id: "reading-capture", name: "Reading Capture", emoji: "📚", area: "mind", cadence: "ongoing", basic: true, feeds: ["quotes", "reading", "learning"],
    what: "Save the best lines and lessons from what you read and watch.",
    steps: ["Post the line or a photo of the page.", "Add one sentence on why it matters to you.", "Ask me later: \"what did I save about discipline?\""],
  },
  {
    n: 22, id: "decision-journal", name: "Decision Journal", emoji: "⚖️", area: "mind", cadence: "as-needed", feeds: ["decisions"],
    what: "Write down big choices and why, then see how they turned out.",
    steps: ["Post \"Decision: … because …\".", "Add what you expect to happen.", "I ask you in 3 months how it went."],
  },
  {
    n: 23, id: "offline-learning", name: "Offline Learning", emoji: "🧩", area: "mind", cadence: "weekly", weekday: 6,
    what: "One block a week of learning away from screens.",
    steps: ["A book, a class, a museum, or building something with your hands.", "Post one thing you learned in #learning."],
  },
  {
    n: 24, id: "information-diet", name: "Information Diet", emoji: "🥗", area: "mind", cadence: "once",
    what: "Choose what news and feeds get your attention.",
    steps: ["Unfollow 20 accounts that leave you feeling worse.", "Pick 2-3 sources you trust.", "Turn off news notifications."],
  },
  {
    n: 25, id: "annual-review", name: "Annual Review", emoji: "🔭", area: "mind", cadence: "quarterly", day: 7,
    what: "Every 3 months, look back and set the next 3.",
    steps: ["What went well? What didn't? What did I learn?", "Read your goals and Beautiful Life Doc.", "Pick 1-3 things for the next 3 months and post them in #goals."],
  },
  {
    n: 26, id: "no-scripts", name: "Elegant No Scripts", emoji: "🙅", area: "people", cadence: "as-needed",
    what: "Kind, ready-made ways to say no.",
    steps: ["\"I'd love to, but I'm full this month.\"", "\"Not this time, but thank you for thinking of me.\"", "\"Let me check and get back to you.\" Buys time to decide.", "Save your own in #quotes so they're there when you need them."],
  },
  {
    n: 27, id: "date-night-menu", name: "Date Night Menu", emoji: "🍷", area: "people", cadence: "once",
    what: "A ready list of date ideas, so no more \"what do you want to do?\"",
    steps: ["Post 10 date ideas: some free, some at home, some out, one adventure.", "I keep them in the pinned list in #us.", "Pick from it on date night."],
  },
  {
    n: 28, id: "saturday-ritual", name: "Saturdays Ritual", emoji: "☕", area: "people", cadence: "weekly", weekday: 6,
    what: "A small weekly tradition with people you love.",
    steps: ["Pick one: Saturday breakfast, a long walk, a market run.", "Same time each week.", "Protect it like an appointment."],
  },
  {
    n: 29, id: "life-dinner", name: "Life Dinner", emoji: "🍝", area: "people", cadence: "monthly", day: 1, basic: true,
    what: "A monthly dinner to talk about the big stuff together.",
    steps: ["Pick a night each month.", "Three questions: what's going well, what's hard, what do we want next month?", "Post the answers in #us or #goals."],
  },
  {
    n: 30, id: "inner-circle", name: "Inner Circle", emoji: "🫶", area: "people", cadence: "monthly", day: 15,
    what: "Check in with the 5-10 people who matter most.",
    steps: ["List your inner circle in #people.", "Each month, text or call anyone you haven't talked to.", "Post what's new with them so you remember next time."],
  },
  {
    n: 31, id: "calendar-scheduling", name: "Calendar Scheduling", emoji: "🗓️", area: "work", cadence: "once",
    what: "If it has a time, it goes on the calendar.",
    steps: ["Run `/calendar connect` so I can add things for you.", "Put everything with a time on it, even workouts.", "Mention plans in Discord and tap \"Add to Google Calendar\"."],
  },
  {
    n: 32, id: "linkedin-refresh", name: "LinkedIn Refresh", emoji: "🪪", area: "work", cadence: "annually", month: 3, day: 1,
    what: "Update your profile once a year.",
    steps: ["New photo, new headline, latest job or school.", "Add this year's wins from #wins.", "Connect with 5 people you worked with."],
  },
  {
    n: 33, id: "ideal-week", name: "Ideal Week", emoji: "🗺️", area: "work", cadence: "weekly", weekday: 0, basic: true,
    what: "Plan the shape of your week before it starts.",
    steps: ["Sunday: block focus time, workouts, and people time.", "Post your top 3 for the week in #this-week (or your schedule channel).", "Look at it each morning."],
  },
  {
    n: 34, id: "inbox-3210", name: "3-2-1-0 Inbox", emoji: "📨", area: "work", cadence: "daily", slot: "morning",
    what: "Check email at 3 set times, handle each in 2 minutes or put it on 1 list, end at 0.",
    steps: ["Pick 3 email times (say 9, 1, 4).", "Each email: do it if it takes under 2 minutes, add it to 1 to-do list, or archive it.", "End the day at 0."],
  },
  {
    n: 35, id: "text-shortcuts", name: "Text Shortcuts", emoji: "⌨️", area: "work", cadence: "once",
    what: "Type long things with a few letters.",
    steps: ["iPhone: Settings → General → Keyboard → Text Replacement.", "Add your email, address, and phone number.", "Add 3 replies you type often."],
  },
  {
    n: 36, id: "ai-meeting-notes", name: "AI Meeting Notes", emoji: "📝", area: "work", cadence: "once",
    what: "Let an app take meeting notes so you can listen.",
    steps: ["Turn on the notes feature in your meeting app (Zoom, Meet and Teams have one).", "Paste the summary into #inbox and I'll file it.", "Only where everyone agrees to it."],
  },
  {
    n: 37, id: "reputation-radar", name: "Reputation Radar", emoji: "📡", area: "work", cadence: "once",
    what: "Know what people find when they search your name.",
    steps: ["Search your name and look at the first two pages.", "Set a Google Alert for your name.", "Clean up or close old profiles."],
  },
  {
    n: 38, id: "friday-highlights", name: "Friday Highlights", emoji: "🏆", area: "work", cadence: "weekly", weekday: 5, basic: true, feeds: ["wins"],
    what: "Write down 3 wins every Friday.",
    steps: ["Post 3 things that went well this week, big or small.", "I keep them in #wins.", "They make reviews and resumes easy."],
  },
  {
    n: 39, id: "savings-autopilot", name: "Savings Autopilot", emoji: "📈", area: "money", cadence: "once",
    what: "Long-term saving that runs on its own every month.",
    steps: ["If your job offers a retirement match, put in at least enough to get it.", "Set a monthly automatic deposit into a retirement or long-term account.", "Raise it a little each year."],
  },
  {
    n: 40, id: "docs-vault", name: "Important Docs Vault", emoji: "🗄️", area: "money", cadence: "annually", month: 2, day: 1,
    what: "One safe place for IDs, insurance and tax papers.",
    steps: ["Scan IDs, insurance cards, and tax returns into a locked folder or your password manager.", "Check expiry dates once a year.", "Never post these in Discord."],
  },
  {
    n: 41, id: "subscription-reset", name: "Subscription Reset", emoji: "✂️", area: "money", cadence: "quarterly", day: 10,
    what: "Every 3 months, cancel what you don't use.",
    steps: ["Check bank statements for anything that repeats.", "Cancel what you didn't use last month.", "Post what you kept in #money so I can show it next time."],
  },
  {
    n: 42, id: "money-map", name: "Money Map", emoji: "🧭", area: "money", cadence: "annually", month: 1, day: 3,
    what: "A once-a-year picture of everything you own and owe.",
    steps: ["List accounts, savings, debts, and what each is worth.", "Compare with last year.", "Pick one money goal for the year."],
  },
  {
    n: 43, id: "travel-rewards", name: "Travel Rewards", emoji: "✈️", area: "money", cadence: "once",
    what: "Everyday spending earns trips, without debt.",
    steps: ["Only if you pay the card off in full every month.", "Pick one rewards card that fits how you spend.", "Put regular bills on it and set autopay for the full balance."],
  },
  {
    n: 44, id: "credit-check", name: "Credit Check", emoji: "🔍", area: "money", cadence: "quarterly", day: 15,
    what: "Check your credit report for mistakes or fraud.",
    steps: ["Get your free reports at annualcreditreport.com.", "Look for accounts you don't know.", "Dispute anything wrong right away."],
  },
  {
    n: 45, id: "desktop-reset", name: "Desktop Reset", emoji: "🖥️", area: "home", cadence: "weekly", weekday: 0,
    what: "Clear your computer desktop and downloads once a week.",
    steps: ["Move or delete everything on the desktop.", "Empty the downloads folder.", "Empty the trash."],
  },
  {
    n: 46, id: "tab-management", name: "Tab Management", emoji: "🗂️", area: "home", cadence: "daily", slot: "evening",
    what: "Close every tab at the end of the day.",
    steps: ["Anything worth keeping: share the link to Discord and I'll save it.", "Close the rest.", "Start tomorrow with a clean browser."],
  },
  {
    n: 47, id: "home-reset", name: "Home Reset", emoji: "🧹", area: "home", cadence: "daily", slot: "evening", basic: true,
    what: "A 10-minute tidy so the house resets every night.",
    steps: ["Set a 10-minute timer.", "Dishes, surfaces, things back in their homes.", "Stop when the timer ends."],
  },
  {
    n: 48, id: "capsule-wardrobe", name: "Capsule Wardrobe", emoji: "👕", area: "home", cadence: "seasonal", day: 1,
    what: "Fewer clothes you love, swapped each season.",
    steps: ["Pull out what you didn't wear last season.", "Donate or store it.", "Post what you'd like to add and I'll keep the list."],
  },
  {
    n: 49, id: "everything-has-a-home", name: "Everything Has a Home", emoji: "🏡", area: "home", cadence: "once",
    what: "Every item gets a spot: keys, chargers, mail.",
    steps: ["Keys and wallet: one tray by the door.", "Chargers: one drawer or one spot per room.", "Mail: one inbox tray, cleared weekly."],
  },
  {
    n: 50, id: "adulting-day", name: "Adulting Day", emoji: "🧰", area: "home", cadence: "quarterly", day: 20,
    what: "One day each quarter for the boring stuff.",
    steps: ["Renewals, repairs, returns, paperwork, calls you've avoided.", "Make the list from your to-dos.", "Do them all in one go and post what you finished."],
  },
  {
    n: 51, id: "emergency-kit", name: "Emergency Kit", emoji: "🔦", area: "home", cadence: "once",
    what: "A grab-and-go kit for power cuts and emergencies.",
    steps: ["Water, snacks, flashlight, batteries, phone charger, first-aid kit, meds.", "Copies of IDs in a sealed bag.", "See ready.gov/kit for the full list."],
  },
  {
    n: 52, id: "identity-protection", name: "Identity Protection", emoji: "🛡️", area: "home", cadence: "annually", month: 10, day: 1,
    what: "Lock your identity so nobody can open accounts in your name.",
    steps: ["Freeze your credit at Equifax, Experian and TransUnion. It's free.", "Two-step login on email, bank and phone carrier.", "Once a year, check the freezes are still on."],
  },
];

export function system(id: string): LifeSystem | undefined {
  return SYSTEMS.find((s) => s.id === id);
}

/** Find a system by number, id, or (part of) its name. */
export function findSystem(query: string): LifeSystem | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const n = Number(q);
  if (Number.isInteger(n)) return SYSTEMS.find((s) => s.n === n);
  return (
    SYSTEMS.find((s) => s.id === q || s.name.toLowerCase() === q) ??
    SYSTEMS.find((s) => s.name.toLowerCase().includes(q) || s.id.includes(q.replace(/\s+/g, "-")))
  );
}

export const CADENCE_LABEL: Record<Cadence, string> = {
  daily: "daily",
  weekly: "weekly",
  monthly: "monthly",
  quarterly: "every 3 months",
  seasonal: "each season",
  annually: "yearly",
  once: "one-time setup",
  ongoing: "ongoing",
  "as-needed": "when needed",
};

/** Full plain-text playbook for one system. */
export function playbook(s: LifeSystem): string {
  const when = describeWhen(s);
  return `${s.emoji} **${s.name}** · ${CADENCE_LABEL[s.cadence]}${when ? ` (${when})` : ""}\n${s.what}\n${s.steps.map((st, i) => `${i + 1}. ${st}`).join("\n")}`;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function describeWhen(s: LifeSystem): string {
  switch (s.cadence) {
    case "daily":
      return s.slot === "evening" ? "evening check-in" : "morning check-in";
    case "weekly":
      return `${WEEKDAYS[s.weekday ?? 0]}s`;
    case "monthly":
      return `on the ${ordinal(s.day ?? 1)}`;
    case "quarterly":
      return `Jan, Apr, Jul, Oct ${ordinal(s.day ?? 1)}`;
    case "seasonal":
      return `Mar, Jun, Sep, Dec ${ordinal(s.day ?? 1)}`;
    case "annually":
      return `${MONTHS[(s.month ?? 1) - 1]} ${s.day ?? 1}`;
    default:
      return "";
  }
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}
