/**
 * The privacy policy and community guidelines, in plain words. Like the
 * changelog (updates.ts), this is long-form content kept in one file rather
 * than in messages/en.json. When what we store, who processes it or how we
 * moderate changes, change it here in the same pull request and move
 * LEGAL_UPDATED.
 */
export const LEGAL_UPDATED = "2026-12-27";

export interface LegalSection {
  id: string;
  title: string;
  /** Paragraphs; a paragraph that is an array is a bulleted list. */
  body: (string | string[])[];
}

export const privacy: LegalSection[] = [
  {
    id: "short",
    title: "The short version",
    body: [
      "memcard keeps what you need to use it: your email, your profile, and what you log. Most of what you log is public, because sharing it is the point. There are no ads, no trackers and no analytics, and we don't sell or share your data with anyone to market to you.",
      "You can download everything we have about you, or delete your account and all of it, from Settings at any time.",
    ],
  },
  {
    id: "collect",
    title: "What we keep",
    body: [
      [
        "Your account: email address, display name, handle, password (stored only as a one-way hash), bio and picture.",
        "What you log and write: saves, ratings, reviews, play sessions and notes, statuses, shelves, yearly goals, comments, likes, follows, discussions, daily-game results, games you recommend to people and they to you, who you say you played a game with and who says so of you, suggested games you said aren't for you, reports you send and players you block. If you start the clock on a game, which one and when you started.",
        "What moderators decide, if they ever do: about you (what it was, why, your appeal and their answer), and about what you reported.",
        "Accounts you connect, or sign in with: your Steam ID, name and picture there, your games, the hours played and when you last played each, from which we work out your play sessions; or your Riot ID and League matches. Also your time zone, so a session lands on the right day. If you add your own Steam Web API key, it is stored encrypted. If you ask us to bring your Steam wishlist, the games on it. If you look for your Steam friends, we ask Steam for your list of friends that time and don't keep it, only that you looked.",
        "If you ask what's on sale on your wishlist: the country whose prices you see. We suggest the one your connection comes from, and only keep the one you choose.",
        "AI assistants you connect: which ones, and what you let them do.",
        "If you connect a Discord channel: what its webhook is called, and its address, stored encrypted.",
        "To keep you signed in and safe: a session cookie, and for each session the IP address and browser it came from. Short-lived counters limit how often an account or address can do some things, such as sign-in attempts and password checks.",
        "Emails we send you: whether you turned the weekly email on, and when we last sent it.",
        "Notifications outside memcard, if you turn them on: each browser or phone where you did, and the address and keys it gave us to reach it. If you ask to be reminded of the daily puzzle, also your time zone, so it comes in your evening, and when we last did.",
      ],
    ],
  },
  {
    id: "public",
    title: "What other people see",
    body: [
      "Your profile, saves, ratings, reviews, shelves, yearly goals, comments, discussions, follows and badges are public, including to people who aren't signed in and to search engines. So is who you say you played with. Someone you follow, or whom you named first, can say it of you: you're told, and you can take your name off. So are the games, hours and play days a connected Steam or Riot account brings in, and your Steam wishlist if you bring it, even if they're private there. The hours of the day you played at and the shelves you mark as private are shown only to you. While you keep the clock running on a game, the people you follow see that you're playing it, unless you turn that off next to the clock. Your email, password, sessions, notifications, blocks, the country whose prices you see and connected-account IDs and keys are never shown to anyone. If you look for your Steam friends, those who looked for theirs too can see that you're here and what you're called on Steam, until you stop it in Find friends. Only our moderators see the reports you send, and nobody is told who sent them. What they decide about you is between you and them, except that whoever reported something hears whether it was hidden.",
    ],
  },
  {
    id: "why",
    title: "Why we use it",
    body: [
      [
        "To run memcard for you (the contract you agree to by signing up): your diary, profile, feed, suggestions, imports and notifications.",
        "To keep the site safe (our legitimate interest): stopping spam and abuse, handling reports, and keeping accounts secure.",
        "The weekly email, and notifications on your phone or computer, only because you turned them on (your consent); you can turn them off in Settings, and the email from any of them.",
      ],
      "The games we suggest you are the ones most like those you rated highest, pinned, finished or played most, by genre, style and setting, better-known games first; and those that people you follow rated 4 blocks or more. Each says why it's there, and nobody can pay to be in them.",
      "We don't use your data for advertising, and we don't make automated decisions about you.",
    ],
  },
  {
    id: "processors",
    title: "Who helps us run it",
    body: [
      "These companies process data for us, only to provide their service:",
      [
        "Vercel: hosts the site and keeps the daily copy of the database.",
        "Neon: hosts the database, including uploaded pictures.",
        "Brevo (or Resend): sends our emails.",
        "Google and Discord: only if you choose to sign in with them; they tell us your name, email and picture.",
        "Discord: only if you connect a channel of your server; we post there what you finish and what you review. It stays there, even if you change it or leave memcard, until it's deleted in Discord.",
        "Steam (Valve) and Riot Games: only if you connect an account; we ask them for your games and matches, and Steam for your wishlist if you bring it and for your friends when you look for them. We also ask Steam what games cost in a country, without saying who wants to know.",
        "Google, Apple, Mozilla or Microsoft: only if you turn on notifications; whoever makes your browser delivers them, sealed so that only your browser can read them.",
        "Steam (Valve) and IGDB (Twitch): most game covers load straight from their servers, so they see your IP address, as with any picture on the web. They aren't told which page you're on.",
      ],
      "Some of them are in the United States; they transfer data under the EU's standard contractual clauses or the EU–US Data Privacy Framework.",
    ],
  },
  {
    id: "cookies",
    title: "Cookies",
    body: [
      "Only cookies the site needs to work: the ones that keep you signed in, a short-lived one while you connect Steam or make an account with it (ten minutes, and half an hour to fill in the rest), ones that remember what you closed or skipped (the first steps, the daily puzzle's banner, the invitation to set a goal, your Wrapped on the front page, games you didn't want to rate), one for a minute with the badges you've just earned, one that tells which of your devices this is if you turn on notifications, and one that remembers, until you close your browser, that you're not a program copying the site. Your browser also remembers, in its own storage, when you last read What's new; what you're writing, until you send it or sign out; and, if you play the daily puzzle without an account, the day's guesses: we check them as you play but don't save them unless you sign in. No tracking or advertising cookies, so there's no cookie banner.",
    ],
  },
  {
    id: "keep",
    title: "How long we keep it",
    body: [
      "Until you delete it or your account. When you disconnect Steam or Riot you can also remove what it brought in. Deleting your account removes your profile and everything you logged or wrote, including pictures, from the site at once. We copy the database every day and keep each copy for about 30 days, only to recover from a failure; deleted data goes from them as they expire. Sessions end after a week without use, password-reset and change-of-email links after an hour, and verification links after a day. A device stops getting notifications, and we forget it, when you turn them off or sign out there, or when its browser says it's gone. Our host keeps request logs, which include IP addresses, for a short time to keep the site running.",
    ],
  },
  {
    id: "rights",
    title: "Your rights",
    body: [
      "You can see, correct, download and delete your data yourself: edit your profile in Settings, and under Account there, download everything as a file or delete the account. You can also ask us to restrict or stop using your data, or ask anything about it, at the contact address below. If you think we've got it wrong, you can complain to your country's data protection authority.",
    ],
  },
  {
    id: "age",
    title: "Age",
    body: ["memcard is for people aged 16 and over."],
  },
];

export const guidelines: LegalSection[] = [
  {
    id: "spirit",
    title: "The spirit of it",
    body: [
      "memcard is a diary first and a community second. Write about games the way you'd talk about them with friends: honestly, and without making anyone feel small for what they play or how they play it.",
    ],
  },
  {
    id: "dont",
    title: "Not allowed",
    body: [
      [
        "Harassment, threats, or going after someone across reviews, comments and discussions.",
        "Hate or slurs aimed at people for who they are.",
        "Spam: ads, links you're paid to post, the same message again and again, or accounts made to boost ratings.",
        "Pretending to be someone else, or posting someone's private information.",
        "Sexual content involving minors, or anything else illegal where you or we are.",
        "Pirated games, cheats sold for money, or links to either.",
      ],
    ],
  },
  {
    id: "spoilers",
    title: "Spoilers",
    body: [
      "Tick Contains spoilers when a review, comment or post gives away plot or late-game surprises. Spoilers are covered until a reader chooses to see them. Unmarked spoilers can be reported and hidden.",
    ],
  },
  {
    id: "moderation",
    title: "How moderation works",
    body: [
      [
        "Anything people write has a Report link. Say what's wrong with it, and add anything that helps. If it's illegal, say why: which law it breaks, or whose rights. We never say who reported something.",
        "A moderator (a person, not a program) reads every report, next to a copy of what was reported. They leave it as it is, close the discussion to new replies, or hide it (a profile's name, bio and picture go back to the defaults).",
        "You get a notification when they decide about your report, and another if they change it later. If you disagree, report it again and say what they missed. If whoever wrote it deletes it first, your report goes with it.",
        "Moderators can also suspend an account that keeps breaking the rules, or does something serious: for a day, a week, a month, or until they lift it. A suspended player keeps their diary and can read everything and download their data, but can't write in public, like or follow.",
        "Whatever moderators decide about you, you get a notification saying what and why.",
        "If you think it's wrong, open that notification and ask for another look, once per decision. A person reads what you say, and either keeps the decision or takes it back. The answer comes to your notifications.",
        "You can block anyone from their profile: neither of you can follow, like, comment on or reply to the other, and you stop seeing each other's activity.",
      ],
      "If you don't have an account, can't sign in to appeal, or something illegal needs our attention urgently, write to the contact address below, with a link to what it's about. None of this takes away your legal rights: you can also go to court.",
    ],
  },
];
