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
].map((c) => c.toJSON());
