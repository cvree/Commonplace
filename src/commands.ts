import { KITS } from "./kits.js";
import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

// Slash commands are optional extras. Everyday use needs none of them.
export const commandData = [
  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Organize the server by life area: preview first, one tap to build, one tap to undo")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder()
    .setName("garden")
    .setDescription("Tidy the server: sort channels into life areas, archive quiet ones")
    .addSubcommand((s) => s.setName("plan").setDescription("Show what I'd change (nothing changes until you approve)"))
    .addSubcommand((s) => s.setName("undo").setDescription("Put the server back the way it was before the last tidy-up"))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder()
    .setName("build")
    .setDescription("Add just the channels one thing needs (games, screen time, an area…): preview first, one tap to undo")
    .addStringOption((o) =>
      o
        .setName("kit")
        .setDescription("What to build")
        .setRequired(true)
        .addChoices(...KITS.map((k) => ({ name: `${k.emoji} ${k.label}: ${k.blurb}`.slice(0, 100), value: k.key }))),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder()
    .setName("optimize")
    .setDescription("Redesign the server around the channels you use most: preview first, one tap to undo")
    .addStringOption((o) =>
      o
        .setName("for")
        .setDescription("Whose activity to build around (default: yours)")
        .addChoices({ name: "me", value: "me" }, { name: "everyone", value: "everyone" }),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder()
    .setName("tidy")
    .setDescription("Keep the server in the same shape: used channels rise, quiet ones archive, the archive stays lean")
    .addSubcommand((s) => s.setName("now").setDescription("Show this week's tidy now (nothing moves until you tap)"))
    .addSubcommand((s) => s.setName("archive").setDescription("Weed the archive: merge or delete dead channels (you pick each one)"))
    .addSubcommand((s) =>
      s
        .setName("pin")
        .setDescription("Keep a channel in its exact spot, never archived")
        .addChannelOption((o) => o.setName("channel").setDescription("The channel").setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildForum)),
    )
    .addSubcommand((s) =>
      s
        .setName("unpin")
        .setDescription("Let a pinned channel move with use again")
        .addChannelOption((o) => o.setName("channel").setDescription("The channel").setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildForum)),
    )
    .addSubcommand((s) =>
      s
        .setName("settings")
        .setDescription("Weekly auto-tidy, how long before a channel counts as quiet, and new-channel checks")
        .addBooleanOption((o) => o.setName("auto").setDescription("Tidy every Sunday evening by itself (one tap undoes it)"))
        .addIntegerOption((o) => o.setName("quiet_days").setDescription("Days without a message before a channel archives (default 60)").setMinValue(14).setMaxValue(365))
        .addBooleanOption((o) => o.setName("check_new").setDescription("Look at each new channel and suggest an existing one if it repeats it")),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder()
    .setName("transfer")
    .setDescription("Move every message from one channel or thread into another, then delete or archive the old one")
    .addChannelOption((o) =>
      o
        .setName("from")
        .setDescription("The channel or thread to empty")
        .setRequired(true)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread),
    )
    .addChannelOption((o) =>
      o
        .setName("to")
        .setDescription("Where the messages go")
        .setRequired(true)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder()
    .setName("life")
    .setDescription("Your 52 life systems")
    .addSubcommand((s) => s.setName("board").setDescription("All your systems by life area, with this week's check-offs"))
    .addSubcommand((s) =>
      s
        .setName("start")
        .setDescription("Turn on your systems and get daily check-ins")
        .addStringOption((o) =>
          o.setName("which").setDescription("All 52, or 12 basics to start").addChoices({ name: "all 52", value: "all" }, { name: "12 basics", value: "basic" }, { name: "3 to start, add more as I go", value: "small" }),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName("system")
        .setDescription("How one system works")
        .addStringOption((o) => o.setName("name").setDescription("Name or number").setRequired(true).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName("guide")
        .setDescription("Walk me through setting up a system, step by step")
        .addStringOption((o) => o.setName("name").setDescription("Name or number").setRequired(true).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName("on")
        .setDescription("Turn a system on")
        .addStringOption((o) => o.setName("name").setDescription("Name or number").setRequired(true).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName("off")
        .setDescription("Turn a system off")
        .addStringOption((o) => o.setName("name").setDescription("Name or number").setRequired(true).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName("checkins")
        .setDescription("Where your check-ins go")
        .addStringOption((o) =>
          o
            .setName("where")
            .setDescription("Where to post them")
            .setRequired(true)
            .addChoices({ name: "#today", value: "today" }, { name: "a DM", value: "dm" }, { name: "nowhere (pause)", value: "off" }),
        ),
    ),
  new SlashCommandBuilder()
    .setName("birthday")
    .setDescription("Save someone's birthday (or just say \"Mom's birthday is March 3\")")
    .addStringOption((o) => o.setName("name").setDescription("Who").setRequired(true))
    .addStringOption((o) => o.setName("date").setDescription("e.g. March 3 or 3/3").setRequired(true)),
  new SlashCommandBuilder().setName("birthdays").setDescription("Everyone's birthdays, soonest first"),
  new SlashCommandBuilder()
    .setName("mode")
    .setDescription("Choose what I do in a channel")
    .addStringOption((o) =>
      o
        .setName("mode")
        .setDescription("What should I do there?")
        .setRequired(true)
        .addChoices(
          { name: "full: read, sort, summarize", value: "full" },
          { name: "save-only: keep it searchable, never send to AI", value: "save" },
          { name: "off: ignore it completely", value: "off" },
        ),
    )
    .addChannelOption((o) =>
      o
        .setName("channel")
        .setDescription("Defaults to this channel")
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread, ChannelType.PrivateThread),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName("modes").setDescription("See what I do in each channel"),
  new SlashCommandBuilder().setName("review").setDescription("Post the weekly review here right now"),
  new SlashCommandBuilder().setName("status").setDescription("What I've saved, and how much free AI is left today"),
  new SlashCommandBuilder().setName("export").setDescription("Download everything you can see as a file for any AI"),
  new SlashCommandBuilder()
    .setName("chart")
    .setDescription("Chart the numbers you've logged (skin score, sleep, mood…)")
    .addIntegerOption((o) => o.setName("days").setDescription("How far back (default 30)").setMinValue(7).setMaxValue(365)),
  new SlashCommandBuilder()
    .setName("calendar")
    .setDescription("Connect your Google Calendar")
    .addSubcommand((s) =>
      s
        .setName("connect")
        .setDescription("Link your calendar (share it with the bot's Google address first)")
        .addStringOption((o) => o.setName("calendar_id").setDescription("Usually your Gmail address").setRequired(true)),
    )
    .addSubcommand((s) => s.setName("disconnect").setDescription("Stop reading or adding to your calendar"))
    .addSubcommand((s) => s.setName("week").setDescription("Show your next 7 days")),
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Ask how Dodo works, in plain words")
    .addStringOption((o) => o.setName("question").setDescription('e.g. "how do I fix a wrong filing?"')),
  new SlashCommandBuilder()
    .setName("welcome")
    .setDescription("Create or refresh the #welcome-to-dodo channel with the guide and FAQ")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder()
    .setName("guide")
    .setDescription("Walk me through everything Dodo does, and set it up with me as we go")
    .addStringOption((o) =>
      o
        .setName("step")
        .setDescription("Jump straight to one part")
        .addChoices(
          { name: "saving things", value: "save" },
          { name: "finding things again", value: "ask" },
          { name: "reminders", value: "remind" },
          { name: "links, photos and numbers", value: "more" },
          { name: "daily check-ins and habits", value: "checkins" },
          { name: "birthdays", value: "birthdays" },
          { name: "game time", value: "games" },
          { name: "phone screen time", value: "screen" },
          { name: "Google Calendar", value: "calendar" },
          { name: "your day on one page", value: "day" },
          { name: "your weekly recap", value: "recap" },
          { name: "who sees what", value: "privacy" },
          { name: "tidy up the server", value: "server" },
        ),
    ),
  new SlashCommandBuilder()
    .setName("tour")
    .setDescription("Same as /guide: the step-by-step walkthrough"),
  new SlashCommandBuilder()
    .setName("games")
    .setDescription("Track how long you play (only you see it)")
    .addSubcommand((s) => s.setName("on").setDescription("Start noting when Discord shows you playing a game"))
    .addSubcommand((s) => s.setName("off").setDescription("Stop tracking (keeps what's saved)"))
    .addSubcommand((s) =>
      s
        .setName("week")
        .setDescription("Your game time")
        .addIntegerOption((o) => o.setName("days").setDescription("How far back (default 7)").setMinValue(1).setMaxValue(365)),
    )
    .addSubcommand((s) =>
      s
        .setName("limit")
        .setDescription("Get a DM after playing one game this long")
        .addIntegerOption((o) => o.setName("minutes").setDescription("0 turns it off").setRequired(true).setMinValue(0).setMaxValue(720)),
    )
    .addSubcommand((s) => s.setName("forget").setDescription("Delete all your saved game time")),
  new SlashCommandBuilder()
    .setName("macro")
    .setDescription("A day's food from your posts: calories, protein, sugar and more (only you see it)")
    .addStringOption((o) => o.setName("day").setDescription("Like 12.19, 12/19/2026, today or yesterday (no year = the most recent one)"))
    .addBooleanOption((o) => o.setName("share").setDescription("Post it in the channel instead of just to you")),
  new SlashCommandBuilder()
    .setName("saves")
    .setDescription("Your Instagram saves: folders, search by meaning, and bringing them over (only you see them)")
    .addStringOption((o) => o.setName("find").setDescription("Search your saves, like: that pasta reel").setMaxLength(200))
    .addAttachmentOption((o) => o.setName("file").setDescription("Instagram's download file (.zip or saved_posts.json)")),
  new SlashCommandBuilder()
    .setName("screentime")
    .setDescription("Track your phone screen time from a daily screenshot (only you see it)")
    .addSubcommand((s) => s.setName("on").setDescription("Start: I'll walk you through it and remind you each evening"))
    .addSubcommand((s) => s.setName("guide").setDescription("Show me, step by step, how to take and send the screenshot"))
    .addSubcommand((s) =>
      s
        .setName("week")
        .setDescription("Your screen time with a chart")
        .addIntegerOption((o) => o.setName("days").setDescription("How far back (default 7)").setMinValue(1).setMaxValue(90)),
    )
    .addSubcommand((s) =>
      s
        .setName("goal")
        .setDescription("Set a daily screen time goal")
        .addIntegerOption((o) => o.setName("hours").setDescription("Hours a day").setRequired(true).setMinValue(0).setMaxValue(16))
        .addIntegerOption((o) => o.setName("minutes").setDescription("Plus minutes").setMinValue(0).setMaxValue(59)),
    )
    .addSubcommand((s) => s.setName("off").setDescription("Stop the evening reminders (keeps what's saved)"))
    .addSubcommand((s) => s.setName("forget").setDescription("Delete all your saved screen time")),
  new SlashCommandBuilder()
    .setName("checkin")
    .setDescription("Daily check-ins by DM: weight, sleep, water, mood, meds, or your own")
    .addSubcommand((s) =>
      s
        .setName("log")
        .setDescription("Log one now (then I won't ask today)")
        .addStringOption((o) => o.setName("what").setDescription("Which check-in").setRequired(true).setAutocomplete(true))
        .addStringOption((o) => o.setName("value").setDescription("e.g. 182.4, yes, 7, or a few words (leave empty for a form)"))
        .addStringOption((o) => o.setName("time").setDescription("When it happened, e.g. 7:10am (default: now)")),
    )
    .addSubcommand((s) =>
      s
        .setName("on")
        .setDescription("Start a daily check-in (same as tapping it in the welcome menu)")
        .addStringOption((o) => o.setName("what").setDescription("Which check-in").setRequired(true).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName("off")
        .setDescription("Stop a daily check-in (keeps what you logged)")
        .addStringOption((o) => o.setName("what").setDescription("Which check-in").setRequired(true).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName("time")
        .setDescription("Change when I ask")
        .addStringOption((o) => o.setName("what").setDescription("Which check-in").setRequired(true).setAutocomplete(true))
        .addStringOption((o) => o.setName("at").setDescription("e.g. 7:30am").setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName("where")
        .setDescription("Log a check-in in a channel you already use (like weight in #skin-track)")
        .addStringOption((o) => o.setName("what").setDescription("Which check-in").setRequired(true).setAutocomplete(true))
        .addChannelOption((o) =>
          o.setName("channel").setDescription("Where it logs").setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.PublicThread, ChannelType.PrivateThread),
        ),
    )
    .addSubcommand((s) => s.setName("list").setDescription("Your check-ins, when I ask, and how many days this week"))
    .addSubcommand((s) =>
      s
        .setName("history")
        .setDescription("Your log with a chart (only you see it)")
        .addStringOption((o) => o.setName("what").setDescription("Which check-in").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("days").setDescription("How far back (default 30)").setMinValue(2).setMaxValue(365)),
    )
    .addSubcommand((s) => s.setName("new").setDescription("Make your own check-in: it becomes a role anyone can pick"))
    .addSubcommand((s) =>
      s
        .setName("remove")
        .setDescription("Remove a homemade check-in and its role (logs are kept)")
        .addStringOption((o) => o.setName("what").setDescription("Which check-in").setRequired(true).setAutocomplete(true)),
    ),
  new SlashCommandBuilder()
    .setName("roles")
    .setDescription("Post or refresh the pick-your-routines menu (and its roles) in the welcome channel")
    .addBooleanOption((o) => o.setName("repost").setDescription("Delete and post it again at the bottom"))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),
  new SlashCommandBuilder()
    .setName("recap")
    .setDescription("Your weekly recap: trends, habits, what went well and what slipped")
    .addSubcommand((s) => s.setName("now").setDescription("Post your recap for the last 7 days in #weekly-recap now"))
    .addSubcommand((s) =>
      s
        .setName("share")
        .setDescription("Include screen time, game time and DM-only check-ins even when others can see the channel")
        .addStringOption((o) => o.setName("include").setDescription("on or off").setRequired(true).addChoices({ name: "on", value: "on" }, { name: "off", value: "off" })),
    )
    .addSubcommand((s) =>
      s
        .setName("channel")
        .setDescription("Post everyone's weekly recap in a different channel")
        .addChannelOption((o) => o.setName("channel").setDescription("Where recaps go").setRequired(true).addChannelTypes(ChannelType.GuildText)),
    ),
  new SlashCommandBuilder()
    .setName("timeline")
    .setDescription("Your day in one view: habits, saves, reminders, games, screen time")
    .addStringOption((o) => o.setName("day").setDescription("Which day (default today)").addChoices({ name: "today", value: "today" }, { name: "yesterday", value: "yesterday" })),
  new SlashCommandBuilder()
    .setName("printout")
    .setDescription("A printable page: your day, news of the week, a sudoku and more")
    .addStringOption((o) => o.setName("day").setDescription("Which day (default today)").addChoices({ name: "today", value: "today" }, { name: "yesterday", value: "yesterday" }))
    .addStringOption((o) =>
      o
        .setName("every_day")
        .setDescription("Get it by DM every day, ready to print")
        .addChoices({ name: "every evening", value: "evening" }, { name: "every morning (yesterday's day + today's puzzles)", value: "morning" }, { name: "stop", value: "off" }),
    )
    .addStringOption((o) =>
      o
        .setName("edition")
        .setDescription("Which printout you get (your choice only; others keep theirs)")
        .addChoices({ name: "Dodo Daily: four pages (planner, news, story + word hunt, games)", value: "daily" }, { name: "Classic: one sheet", value: "classic" }),
    ),
  new SlashCommandBuilder()
    .setName("paper")
    .setDescription("Your Dodo Daily: what it reads, why things appeared, a preview")
    .addSubcommand((s) => s.setName("preview").setDescription("Make a preview now (doesn't count as delivered)"))
    .addSubcommand((s) => s.setName("sources").setDescription("Which channels your paper can read, and what's missing"))
    .addSubcommand((s) => s.setName("why").setDescription("Why each personal item was in your latest paper"))
    .addSubcommand((s) =>
      s
        .setName("edition")
        .setDescription("Switch your printout between Dodo Daily and the classic sheet")
        .addStringOption((o) => o.setName("style").setDescription("Which one").setRequired(true).addChoices({ name: "Dodo Daily (four pages)", value: "daily" }, { name: "Classic (one sheet)", value: "classic" })),
    )
    .addSubcommand((s) => s.setName("exclude").setDescription("Keep a channel out of your paper").addChannelOption((o) => o.setName("channel").setDescription("The channel").setRequired(true)))
    .addSubcommand((s) => s.setName("include").setDescription("Let your paper read a channel again").addChannelOption((o) => o.setName("channel").setDescription("The channel").setRequired(true))),
].map((c) => c.toJSON());
