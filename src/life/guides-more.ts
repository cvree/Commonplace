import type { Guide } from "./guides.js";

/** Walkthroughs for the habits and rhythms: how to get each one going, so the daily tap is easy. */

const COMPUTERS = [
  { id: "mac", label: "Mac", emoji: "🍎" },
  { id: "windows", label: "Windows", emoji: "🪟" },
];

const remindStep = (what: string) => ({
  title: "Want a nudge?",
  lines: [`Pick a time and I'll ping you every day to ${what}.`, "Tap **✍️ Pick a reminder time**, or skip this with **Done, next**."],
  ask: "remind-daily" as const,
});

export const MORE_GUIDES: Record<string, Guide> = {
  "basic-budget": {
    steps: [
      { title: "Pick 4 buckets", lines: ["Keep it simple: **bills**, **food**, **fun**, **saving**.", "Everything you spend fits in one of these."] },
      {
        title: "Find your numbers",
        lines: ["Open your bank app and look at last week's spending.", "Most bank apps group it for you under **Spending** or **Insights**. Otherwise add it up roughly. Close enough is fine."],
      },
      { title: "Post them", lines: ["Post your totals in #money, like `food 120, fun 60, bills 400, saving 50`.", "I chart them so you can see the trend."] },
      { title: "Every Sunday", lines: ["It'll show up on your Sunday check-in. 10 minutes, same steps.", "Tap it when you've posted your numbers."] },
    ],
  },

  "weekly-meal-plan": {
    steps: [
      { title: "Pick 3 or 4 dinners", lines: ["Choose from recipes you've saved here, or meals you already know.", "Ask me \"what recipes did I save?\" if you need ideas."] },
      { title: "Make one grocery list", lines: ["Write down everything those dinners need, and check what you already have.", "Post it as a list in Discord and I'll keep it pinned."] },
      { title: "Cook double", lines: ["Make twice as much and lunches are leftovers. Fewer decisions all week."] },
      { title: "Every Sunday", lines: ["It shows up on your Sunday check-in. Tap it once the plan and list are done."] },
    ],
  },

  "evening-routine": {
    steps: [
      { title: "Pick your 3 steps", lines: ["Keep it short so you'll actually do it. For example:", "1. Lay out tomorrow: clothes, bag, keys.", "2. Wash up and do your skin routine.", "3. Screens down, lights low."] },
      { title: "Anchor it", lines: ["Tie it to something you already do every night, like right after you brush your teeth.", "Put anything you need for it (bag, clothes) where you'll see it."] },
      { title: "Check it off", lines: ["It's on your evening check-in. Tap it when you're done."] },
    ],
  },

  "gift-ideas-list": {
    steps: [
      {
        title: "Catch ideas when you hear them",
        lines: ["When someone mentions something they'd love, post it right away, anywhere: \"Mom would love that pottery class\".", "Put their name in it so I know who it's for."],
      },
      { title: "Add what you already know", lines: ["Take 2 minutes now. Post one idea for each person you buy gifts for."] },
      { title: "When it's time", lines: ["Their birthday reminder shows your ideas. Or ask me \"gift ideas for Mom?\" any time."] },
    ],
  },

  "packing-checklist": {
    steps: [
      { title: "Your list", lines: ["I keep one packing list for you: phone and charger, ID, keys, meds, toiletries, clothes, headphones and more.", "Post `packing list` anytime to see it."] },
      { title: "Add your own", lines: ["What do you always forget? Add them so they're on every list.", "Tap **✍️ Add to my packing list**, one per line."], ask: "packing-extras" },
      { title: "On trips", lines: ["When you mention a trip or flight, I send the list automatically."] },
    ],
  },

  "sleep-environment": {
    steps: [
      { title: "Make it dark", lines: ["Blackout curtains, or a cheap sleep mask.", "Cover little lights on chargers and TVs with tape."] },
      { title: "Make it cool", lines: ["Most people sleep best a little cool, around 65-68°F (18-20°C).", "Open a window or use a fan."] },
      { title: "Make it quiet", lines: ["Foam earplugs, or a fan or white noise app."] },
      { title: "Make it for sleep", lines: ["Move work stuff and laundry piles out of sight of the bed."] },
    ],
  },

  "daily-reset": {
    steps: [
      { title: "Pick a time", lines: ["Around lunch is best. 15 minutes.", "Put it on your calendar as a repeating event, so meetings don't take it."] },
      { title: "What to do", lines: ["Walk outside, stretch, refill your water.", "No phone. That's the whole point."] },
      remindStep("take your reset"),
    ],
  },

  "minimum-workout": {
    steps: [
      {
        title: "Pick your tiny workout",
        lines: ["Something under 10 minutes that you'll do even on bad days. More is a bonus, never the rule."],
        choose: [
          { id: "walk", label: "Brisk walk", emoji: "🚶" },
          { id: "body", label: "Pushups and squats", emoji: "💪" },
          { id: "stretch", label: "Stretch / yoga", emoji: "🧘" },
        ],
      },
    ],
    paths: {
      walk: [{ title: "Your workout: a 10-minute walk", lines: ["Shoes by the door. Walk fast enough that talking is a little hard.", "Out 5 minutes, back 5 minutes."] }],
      body: [{ title: "Your workout: 3 rounds", lines: ["10 squats, 5 pushups (on your knees is fine), 20 seconds of plank.", "Do it 3 times. About 6 minutes."] }],
      stretch: [
        {
          title: "Your workout: 10 minutes of stretching",
          lines: ["Search YouTube for \"10 minute yoga for beginners\" and save the one you like.", "Same video every day is fine."],
          links: [{ label: "Find a video", url: "https://www.youtube.com/results?search_query=10+minute+yoga+for+beginners" }],
        },
      ],
    },
    after: [
      { title: "Make it automatic", lines: ["Tie it to something you do every day, like right after coffee or right after work."] },
      remindStep("do your workout"),
      { title: "Check it off", lines: ["Tap it on your morning check-in, or post \"worked out 20 min\" and I'll count it."] },
    ],
  },

  hydration: {
    steps: [
      { title: "Get a bottle", lines: ["One water bottle you like. Fill it in the morning and keep it where you sit."] },
      { title: "Tie it to meals", lines: ["A glass of water with every meal. That's 3 without thinking."] },
      remindStep("refill your water"),
      { title: "Track it (optional)", lines: ["Post \"water 6 cups\" now and then and I'll chart it."] },
    ],
  },

  "mood-playlist": {
    steps: [
      { title: "Pick your songs", lines: ["Think of 5 songs that always lift you up.", "Post them in #mood (links work best). I'll keep them for low days."] },
      {
        title: "Make a real playlist",
        lines: ["Spotify: **Your Library** → **+** → **Playlist**.", "Apple Music: **Library** → **Playlists** → **New Playlist**.", "YouTube Music: **Library** → **New playlist**.", "Name it something like \"Lift me up\"."],
      },
      { title: "How I use it", lines: ["When you log a low mood (\"mood 3/10\"), I'll send your songs back to you."] },
    ],
  },

  "beautiful-life-doc": {
    steps: [
      { title: "Picture a great ordinary day", lines: ["Not a vacation. A normal Tuesday that would feel amazing.", "Where do you wake up? Who's there? What do you do? How do you feel?"] },
      { title: "Write it down", lines: ["Post it in #goals, in as much detail as you like. Messy is fine."] },
      { title: "Keep adding", lines: ["When something inspires you, add it. I bring it up in your quarterly review."] },
    ],
  },

  "reading-capture": {
    steps: [
      { title: "Save the good parts", lines: ["When a line hits you, post it, or snap a photo of the page and post that.", "Works for books, articles, videos and podcasts."] },
      { title: "Add one sentence", lines: ["Why does it matter to you? One sentence makes it much easier to find and use later."] },
      { title: "Find it later", lines: ["Ask me anything: \"what did I save about discipline?\""] },
    ],
  },

  "decision-journal": {
    steps: [
      { title: "Write the decision", lines: ["For big choices, post: `Decision: I'm taking the new job because …`"] },
      { title: "Add what you expect", lines: ["\"I expect to be less stressed and earn more within 6 months.\""] },
      { title: "I'll check back", lines: ["In 3 months I'll ask how it turned out. Over time you learn how you decide well."] },
    ],
  },

  "offline-learning": {
    steps: [
      { title: "Pick your thing", lines: ["A book, a class, a museum, cooking something new, building something with your hands."] },
      { title: "Block the time", lines: ["Saturday works well. Put 1-2 hours on your calendar."] },
      { title: "Share one thing", lines: ["Post one thing you learned in #learning. It shows up on your Saturday check-in."] },
    ],
  },

  "annual-review": {
    steps: [
      { title: "Find a quiet hour", lines: ["It comes around every 3 months. Grab a coffee and a quiet spot."] },
      { title: "Look back", lines: ["What went well? What didn't? What did I learn?", "Ask me \"what were my wins the last 3 months?\" for help remembering."] },
      { title: "Look ahead", lines: ["Read your goals and Beautiful Life Doc.", "Pick 1 to 3 things for the next 3 months and post them in #goals."] },
    ],
  },

  "no-scripts": {
    steps: [
      { title: "Your ready-made noes", lines: ["\"I'd love to, but I'm full this month.\"", "\"Not this time, but thank you for thinking of me.\"", "\"Let me check and get back to you.\" (buys time to decide)"] },
      { title: "Make them yours", lines: ["Rewrite them in your own words and post them in #quotes, so they're there when you need them."] },
      { title: "Use one this week", lines: ["Next time you want to say no, use a script. It gets easier every time."] },
    ],
  },

  "saturday-ritual": {
    steps: [
      { title: "Pick a ritual", lines: ["Saturday breakfast, a long walk, a farmers market run, a movie night. Something small you both enjoy."] },
      { title: "Pick a time", lines: ["Same time every week. Put it on the calendar as a repeating event."] },
      { title: "Protect it", lines: ["Treat it like an appointment. It shows up on your Saturday check-in."] },
    ],
  },

  "linkedin-refresh": {
    steps: [
      { title: "Update the basics", lines: ["New photo, a headline that says what you do now, your latest job or school."], links: [{ label: "Open LinkedIn", url: "https://www.linkedin.com/in/" }] },
      { title: "Add your wins", lines: ["Ask me \"what were my wins this year?\" and add the best ones."] },
      { title: "Reconnect", lines: ["Connect with 5 people you worked or studied with this year."] },
    ],
  },

  "ideal-week": {
    steps: [
      { title: "Block the big rocks", lines: ["On Sunday, open your calendar and block focus time, workouts and people time first.", "Everything else fits around them."] },
      { title: "Pick your top 3", lines: ["What 3 things would make this week a win? Post them in #this-week (or your schedule channel)."] },
      { title: "Look at it daily", lines: ["Glance at your top 3 each morning. It shows up on your Sunday check-in."] },
    ],
  },

  "inbox-3210": {
    steps: [
      { title: "Pick 3 email times", lines: ["For example 9am, 1pm and 4pm. Outside those, email stays closed.", "Turn off email notifications on your phone: Settings → Notifications → Mail."] },
      { title: "The rule for each email", lines: ["Under 2 minutes? Do it now.", "Longer? Put it on 1 to-do list.", "Not needed? Archive it."] },
      remindStep("check email (start with your first email time)"),
      { title: "End at 0", lines: ["At your last check, the inbox is empty. Tap it on your morning check-in."] },
    ],
  },

  "ai-meeting-notes": {
    steps: [{ title: "Which meeting app do you use?", lines: ["Only use notes where everyone in the meeting is OK with it."], choose: [{ id: "zoom", label: "Zoom", emoji: "🎥" }, { id: "meet", label: "Google Meet", emoji: "📹" }, { id: "teams", label: "Teams", emoji: "💼" }, { id: "free", label: "Free app", emoji: "🆓" }] }],
    paths: {
      zoom: [{ title: "Zoom AI Companion", lines: ["In a meeting, click **AI Companion** → **Meeting summary**. It's included on paid Zoom plans.", "The summary arrives by email after the meeting."] }],
      meet: [{ title: "Take notes for me", lines: ["In a meeting, click the pencil icon (**Take notes for me**). It needs a Google Workspace plan with Gemini.", "The notes land in Google Docs and your calendar event."] }],
      teams: [{ title: "Teams recap", lines: ["Record or transcribe the meeting, then open **Recap** in the meeting chat. Full AI notes need Teams Premium or Copilot."] }],
      free: [{ title: "Otter.ai", lines: ["Otter has a free plan that joins Zoom, Meet and Teams calls and writes notes.", "Sign up and connect your calendar."], links: [{ label: "Otter.ai", url: "https://otter.ai/" }] }],
    },
    after: [{ title: "Send them to me", lines: ["Paste the summary into #inbox and I'll file it, so you can ask about it later."] }],
  },

  "friday-highlights": {
    steps: [
      { title: "3 wins, every Friday", lines: ["Big or small: finished a project, cooked a great dinner, called your grandma."] },
      { title: "Post them", lines: ["Post them in #wins. It shows up on your Friday check-in."] },
      { title: "Why it pays off", lines: ["Reviews, resumes and bad days all get easier when you have a list of wins. Ask me \"my wins this year\" any time."] },
    ],
  },

  "money-map": {
    steps: [
      { title: "List what you have", lines: ["Checking, savings, retirement, investments, and roughly what each is worth today."] },
      { title: "List what you owe", lines: ["Credit cards, student loans, car loan, anything else, with balances."] },
      { title: "Compare and pick a goal", lines: ["Have minus owe = your net worth. Compare with last year.", "Pick one money goal for the year and post it in #money."] },
    ],
  },

  "travel-rewards": {
    steps: [
      { title: "Only if…", lines: ["Only do this if you pay the card off in full every month. Interest wipes out any rewards."] },
      { title: "Pick one card", lines: ["Compare cards on a site like NerdWallet. Pick one that rewards what you spend most on (groceries, dining, travel)."], links: [{ label: "Compare cards", url: "https://www.nerdwallet.com/best/credit-cards/travel" }] },
      { title: "Make it automatic", lines: ["Put regular bills on it, then set the card's autopay to the **full statement balance**."] },
    ],
  },

  "desktop-reset": {
    steps: [{ title: "Which computer?", lines: ["Once a week, 5 minutes."], choose: COMPUTERS }],
    paths: {
      mac: [
        { title: "Clear the desktop", lines: ["Make a folder called \"Old desktop\". Select everything on the desktop (**⌘A**) and drag it in.", "Tip: right-click the desktop → **Use Stacks** keeps it tidy automatically."] },
        { title: "Downloads and trash", lines: ["Finder → **Downloads** → **⌘A** → drag to Trash (keep anything you need first).", "Right-click the Trash → **Empty Trash**."] },
      ],
      windows: [
        { title: "Clear the desktop", lines: ["Make a folder called \"Old desktop\". Click the desktop, press **Ctrl+A**, and drag everything in."] },
        {
          title: "Downloads and trash",
          lines: ["File Explorer → **Downloads** → **Ctrl+A** → **Delete** (keep anything you need first).", "Right-click the Recycle Bin → **Empty Recycle Bin**.", "Optional: Settings → System → Storage → **Storage Sense** cleans Downloads automatically."],
        },
      ],
    },
    after: [{ title: "Every Sunday", lines: ["It shows up on your Sunday check-in. Tap it when you're done."] }],
  },

  "tab-management": {
    steps: [
      { title: "Save what matters", lines: ["Anything worth keeping: share the link into Discord and I'll save and summarize it."] },
      { title: "Close the rest", lines: ["Chrome or Edge: right-click a tab → **Close other tabs**.", "Safari: right-click a tab → **Close Other Tabs**.", "Phone: in the tabs view, long-press the X or **Done** → **Close All Tabs**."] },
      { title: "Start clean", lines: ["Tomorrow starts with an empty browser. It's on your evening check-in."] },
    ],
  },

  "home-reset": {
    steps: [
      { title: "Set a 10-minute timer", lines: ["Just 10 minutes. Stop when it rings, even if you're not done."] },
      { title: "The order", lines: ["1. Dishes in the dishwasher or sink.", "2. Wipe the counters and table.", "3. Things back where they live."] },
      { title: "Make it a habit", lines: ["Same time every night, like right after dinner. Music helps. It's on your evening check-in."] },
    ],
  },

  "capsule-wardrobe": {
    steps: [
      { title: "Pull out what you didn't wear", lines: ["Go through your closet. Anything you didn't wear last season goes in a pile."] },
      { title: "Donate or store", lines: ["Donate what you don't love. Store off-season clothes in a bin under the bed."] },
      { title: "Note the gaps", lines: ["What's missing? Post it (\"need: black jeans\") and I'll keep the list for next time you shop."] },
    ],
  },

  "everything-has-a-home": {
    steps: [
      { title: "Keys and wallet", lines: ["One tray or hook right by the door. They go there the moment you walk in."] },
      { title: "Chargers", lines: ["One drawer for spare cables, and one charging spot per room you use."] },
      { title: "Mail and papers", lines: ["One inbox tray. Clear it once a week: toss, act, or file."] },
      { title: "Everything else", lines: ["When something has no home, give it one right then. If it never gets used, let it go."] },
    ],
  },

  "adulting-day": {
    steps: [
      { title: "Make the list", lines: ["Renewals, repairs, returns, paperwork, calls you've been avoiding.", "Ask me \"what to-dos have I been putting off?\" for help."] },
      { title: "Block the day", lines: ["Put a half-day on your calendar. Snacks and music make it better."] },
      { title: "Do it all in one go", lines: ["Start with the one you dread most. Post what you finished. It feels great."] },
    ],
  },
};
