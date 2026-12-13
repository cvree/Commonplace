import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";

// Slash commands are optional extras. Everyday use needs none of them.
export const commandData = [
  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Preview a tidy server layout, then build it with one tap")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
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
].map((c) => c.toJSON());
