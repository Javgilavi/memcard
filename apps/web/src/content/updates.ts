/**
 * What shipped and what's coming, for /changelog and /roadmap. Kept in the
 * repo rather than the database: add an entry in the same pull request as the
 * feature, newest at the top. Like the game catalogue, this is content, not
 * interface text, so it lives here instead of messages/en.json.
 *
 * Links: `href` is a path in the app. Paths starting with `me:` point into the
 * reader's own profile (`me:/badges` is `/u/<handle>/badges`) and are left out
 * for visitors, so every entry needs at least one plain link.
 */

export interface UpdateLink {
  label: string;
  href: string;
}

export interface ChangelogEntry {
  /** Stable and unique: the "New" dot remembers the latest one a player has seen. */
  id: string;
  /** ISO date it went live. */
  date: string;
  title: string;
  /** A few short, plain sentences, one per line. */
  lines: string[];
  links: UpdateLink[];
}

export interface RoadmapItem {
  title: string;
  body: string;
}

export type RoadmapStage = "next" | "later" | "notPlanned";

export const changelog: ChangelogEntry[] = [
  {
    id: "2026-12-30-memories",
    date: "2026-12-30",
    title: "On this day",
    lines: [
      "If you finished a game on this very day of another year, Home says so: how long ago, what you gave it, and the way back to what you wrote.",
      "Dates you bring from other sites count too.",
    ],
    links: [
      { label: "Your diary", href: "me:diary" },
      { label: "Bring your games", href: "/settings/import" },
    ],
  },
  {
    id: "2026-12-30-shelf-dares",
    date: "2026-12-30",
    title: "Dare your friends with a shelf of yours",
    lines: [
      "“How many of these have you played?”, with the games you choose. Put five or more on a shelf, tap Dare your friends and send the link.",
      "They tap the ones they've played and see who's ahead, without an account.",
      "There's a picture of the result for their stories.",
    ],
    links: [
      { label: "Your shelves", href: "me:shelves" },
      { label: "Players' shelves", href: "/shelves" },
    ],
  },
  {
    id: "2026-12-30-weekly-email",
    date: "2026-12-30",
    title: "The weekly email, also for those who play alone",
    lines: [
      "It used to be about other people. Now it starts with you: what you played and finished, and how your goal for the year goes.",
      "Then the games on your lists that come out in the days ahead, and three picked for you.",
      "It's off until you turn it on, and a quiet week still sends nothing.",
    ],
    links: [{ label: "Turn it on", href: "/settings/notifications#email" }],
  },
  {
    id: "2026-12-30-series-left",
    date: "2026-12-30",
    title: "What's left in your series, and a search that knows what you mean",
    lines: [
      "For you has a new row: the best-known game you haven't played of each series you like.",
      "Under each one, how many of the series you've played. Tap its name for all of its games.",
      "Search for a kind of game, like “nintendo 64” or “co-op puzzle”, and you get a list of them. Or for “games like hades”.",
    ],
    links: [
      { label: "For you", href: "/for-you" },
      { label: "Co-op puzzle games", href: "/search?q=co-op+puzzle" },
    ],
  },
  {
    id: "2026-12-30-consoles",
    date: "2026-12-30",
    title: "Go through your old consoles",
    lines: [
      "What did you play on? Pick the Switch, the PlayStation 2 or the Game Boy, and tap the games you played.",
      "First come the ones each console is remembered by, and all of them go in your library at once.",
      "It's part of getting started, and you'll find it in Settings, under Connections.",
    ],
    links: [
      { label: "Pick games you've played", href: "/start" },
      { label: "Straight to the Nintendo 64", href: "/start?on=n64" },
    ],
  },
  {
    id: "2026-12-30-scenes",
    date: "2026-12-30",
    title: "Browse the Game Boy, the Nintendo 64 and other old consoles",
    lines: [
      "Famous games without a cover were missing from every list: Tetris, the classics of old consoles, most phone games. Now they're there, and you can browse them by console.",
      "Games without a cover show a pixel scene of their genre: a castle for role-playing games, a road for racing, a stadium for sports. By day, at sunset or at night.",
    ],
    links: [
      { label: "Game Boy", href: "/games?platform=gb" },
      { label: "Nintendo 64", href: "/games?platform=n64" },
    ],
  },
  {
    id: "2026-12-27-labels",
    date: "2026-12-27",
    title: "GTA VI, Mario Kart, Pokémon and many more get a label",
    lines: [
      "Some of the best known games aren't on Steam, so they had no cover and no description, and didn't show up in any list. Now they do.",
      "Until we have the official art, we drew each of them a label, pixel by pixel. Their pages say so.",
      "There's a new checklist too: 30 Nintendo games. How many have you played?",
    ],
    links: [
      { label: "Count yours", href: "/checklists/30-nintendo-games" },
      { label: "Grand Theft Auto VI", href: "/games/grand-theft-auto-vi" },
    ],
  },
  {
    id: "2026-12-27-feeds",
    date: "2026-12-27",
    title: "Release days in your calendar, and your diary as a feed",
    lines: [
      "The games you want that have a day to come can be in your own calendar: Apple's, Google's or any that takes an address. It keeps up with your wishlist and with days that move.",
      "It's on your wishlist, under “Put the release days in your calendar”.",
      "Every diary is also a feed (RSS) now, for a feed reader or for a program that posts it somewhere else. Yours is in your settings.",
    ],
    links: [
      { label: "Your wishlist", href: "me:/queue?status=wishlist" },
      { label: "Release calendar", href: "/releases" },
      { label: "Your feed", href: "/settings#elsewhere" },
    ],
  },
  {
    id: "2026-12-27-showcase",
    date: "2026-12-27",
    title: "Your memcard on other sites",
    lines: [
      "A picture with your last games, how you rated them and how many you've played, for your GitHub profile, a forum or your own page.",
      "Copy a line from your settings and paste it there. It follows your diary by itself.",
      "Your profile also fills its four slots with a tap now: with the games you rated highest.",
    ],
    links: [{ label: "Get yours", href: "/settings#elsewhere" }],
  },
  {
    id: "2026-12-27-still-playing",
    date: "2026-12-27",
    title: "Still playing that one?",
    lines: [
      "Home asks about a game you haven't touched for three weeks. One tap says it's finished, paused or dropped, or that you're still on it.",
      "A finished one is dated on the last day you played it, and you can rate it right there.",
    ],
    links: [
      { label: "Go to Home", href: "/" },
      { label: "Your games", href: "me:/queue" },
    ],
  },
  {
    id: "2026-12-27-months",
    date: "2026-12-27",
    title: "Your month in games",
    lines: [
      "Every month has a page now: a calendar with the game you played on each day, your hours, the best of the month and how it compares with the one before.",
      "Post the calendar as a picture for stories, or share the page.",
      "On the first of the month you hear that the last one is ready. In January it's the whole year's turn, with Wrapped. Earlier months are a tap away, from your diary and from each year's Wrapped.",
    ],
    links: [
      { label: "Your latest month", href: "me:/months" },
      { label: "Release calendar", href: "/releases" },
    ],
  },
  {
    id: "2026-12-27-checklists",
    date: "2026-12-27",
    title: "How many of these 100 games have you played?",
    lines: [
      "Checklists: 100 games everybody talks about, 40 indie games, 30 role-playing games, 24 hard ones and 20 quiet ones. Tap the ones you know and see your number.",
      "Dare a friend with a link that says how many you've played, or post a picture of your list.",
      "What's in your library is ticked already, and the rest goes in with a tap. Without an account it works too, and your ticks come along when you sign up.",
    ],
    links: [
      { label: "Count yours", href: "/checklists/100-games" },
      { label: "All the checklists", href: "/checklists" },
    ],
  },
  {
    id: "2026-12-27-play-stories",
    date: "2026-12-27",
    title: "Post what you play",
    lines: [
      "Everything you save can be a tall picture for the stories of Instagram, WhatsApp and the like: the cover, your rating and what you wrote.",
      "Open one of your saves and tap “Picture for stories”. A review with spoilers stays off it.",
    ],
    links: [
      { label: "Your diary", href: "me:/diary" },
      { label: "Save a play", href: "/log" },
    ],
  },
  {
    id: "2026-12-27-new-badges",
    date: "2026-12-27",
    title: "New badges, and a word when you earn one",
    lines: [
      "Eight more to earn: finish a whole series, keep up with the daily puzzle for a week or a month, solve it at the first try, play with friends, recommend a game that gets played, reach your goal for the year, or log a thousand hours.",
      "Every badge has its own pixel picture now.",
      "You hear about a badge when you earn it, in your notifications and on your phone if you turned them on there.",
    ],
    links: [
      { label: "Your badges", href: "me:/badges" },
      { label: "Today's puzzle", href: "/daily" },
    ],
  },
  {
    id: "2026-12-27-steam-sign-in",
    date: "2026-12-27",
    title: "Continue with Steam",
    lines: [
      "Make an account with your Steam one: choose a handle, and the games you've played there are waiting to be rated. No password to think up.",
      "Already here? Turn it on in Settings → Connections, and Steam signs you in too.",
      "If you connect Steam in your first steps, you stay there and see your games arrive.",
    ],
    links: [
      { label: "Connections", href: "/settings/connections" },
      { label: "Sign in", href: "/sign-in" },
    ],
  },
  {
    id: "2026-12-27-played-with",
    date: "2026-12-27",
    title: "Say who you played with",
    lines: [
      "When you save a play, say which of the people who follow you played it too.",
      "They'll hear about it, and can have it in their own diary with a tap, already filled in. Or take their name off, if it wasn't them.",
      "Comparing tastes with a friend now starts with the games you've played together.",
    ],
    links: [{ label: "Find your friends", href: "/people" }],
  },
  {
    id: "2026-12-27-kept-writing",
    date: "2026-12-27",
    title: "What you write doesn't get lost",
    lines: [
      "When something can't be saved, because a date is wrong or your connection dropped, everything you filled in stays where it was.",
      "Half-written reviews, posts and comments are still there when the page reloads or you come back to it. Close the tab or sign out, and they're gone.",
      "A tap that doesn't get through, on Follow or a like say, is undone and tells you so. The page stays.",
    ],
    links: [{ label: "Save a play", href: "/log" }],
  },
  {
    id: "2026-12-26-past-puzzles",
    date: "2026-12-26",
    title: "The puzzles you missed",
    lines: [
      "Every daily puzzle since the first is there to play whenever you like, and a calendar shows how you did in each.",
      "They're for fun: they give no points and don't count for your days in a row.",
      "A friend's challenge no longer ends at midnight. Open it the next day, and you can still play that puzzle.",
    ],
    links: [{ label: "Past puzzles", href: "/daily/past" }],
  },
  {
    id: "2026-12-26-games-like",
    date: "2026-12-26",
    title: "What to play after a game you loved",
    lines: [
      "Every well-known game now has a page with the 24 games most like it, what each has in common with it and what it's about.",
      "Put the ones you like on your wishlist right there. The ones you've played are marked.",
      "Find it at the end of a game's page, under “Games like…”.",
    ],
    links: [
      { label: "Games like Hades", href: "/games-like/hades" },
      { label: "Games like Stardew Valley", href: "/games-like/stardew-valley" },
    ],
  },
  {
    id: "2026-12-26-daily-reminder",
    date: "2026-12-26",
    title: "A nudge for the daily puzzle",
    lines: [
      "Ask for it, and memcard reminds you in the evening when you haven't played that day's puzzle.",
      "It comes as a notification on your phone or computer, once a day at most, and it goes quiet if you stop playing.",
    ],
    links: [{ label: "Turn it on", href: "/settings/notifications#daily" }],
  },
  {
    id: "2026-12-26-install",
    date: "2026-12-26",
    title: "memcard as an app",
    lines: [
      "There's a page that puts memcard on your phone or computer: one button where the browser allows it, and three steps where it doesn't.",
      "On Android, hold its icon to go straight to today's puzzle.",
      "With a friend next to you? Find friends has a code that opens your profile on their phone when they point its camera at it.",
    ],
    links: [
      { label: "Get the app", href: "/install" },
      { label: "Find friends", href: "/people" },
    ],
  },
  {
    id: "2026-12-26-challenge",
    date: "2026-12-26",
    title: "Challenge a friend",
    lines: [
      "Once you've finished the daily puzzle, send it to a friend: they see how many tries you needed before they start, and who won when they finish.",
      "They don't need an account to play.",
    ],
    links: [{ label: "Today's puzzle", href: "/daily" }],
  },
  {
    id: "2026-12-26-daily-streaks",
    date: "2026-12-26",
    title: "Days in a row",
    lines: [
      "The daily puzzle counts the days you've played in a row, and keeps your record. Your shared result says it too.",
      "There are new puzzles every day until November: 131 more covers, 104 words and 70 games and characters to guess from clues.",
      "Covers show their title last now, and a guess from the right series tells you you're close.",
      "It's less picky about names: Hades 2 will do for Hades II, and so will any edition of a game.",
    ],
    links: [{ label: "Today's puzzle", href: "/daily" }],
  },
  {
    id: "2026-12-26-daily-for-all",
    date: "2026-12-26",
    title: "A daily puzzle to share",
    lines: [
      "Anyone can play the daily puzzle now, without an account: send your result to a friend and they can try at once.",
      "If they join afterwards, their guesses come with them.",
      "When you finish, you see how long until the next one, and the way to the game it was about.",
    ],
    links: [{ label: "Today's puzzle", href: "/daily" }],
  },
  {
    id: "2026-12-26-next-step",
    date: "2026-12-26",
    title: "No more dead ends",
    lines: [
      "Pages with nothing in them yet say what to do next: pick the games you've played, log a session or find your friends.",
      "A link to a game that isn't here offers to search for it, and Community finds discussions by the game's name too.",
    ],
    links: [{ label: "Community", href: "/community" }],
  },
  {
    id: "2026-12-25-lighter",
    date: "2026-12-25",
    title: "Lighter on a phone",
    lines: [
      "Covers now come in the size a phone shows. The front page downloads an eighth of the pictures it did, and on a slow connection Browse shows its first cover more than a second sooner.",
    ],
    links: [{ label: "Browse", href: "/games" }],
  },
  {
    id: "2026-12-25-links",
    date: "2026-12-25",
    title: "Paste a link, find the game",
    lines: [
      "The search takes links: paste the address of a game on Steam, or in most other shops, and it finds the game here.",
      "On Android, install memcard on your home screen and it's one of the apps to share a game's page with.",
      "The search page starts with something to pick: a genre, when you don't know what to look for.",
    ],
    links: [{ label: "Search", href: "/search" }],
  },
  {
    id: "2026-12-25-discord",
    date: "2026-12-25",
    title: "Your Discord server hears what you finish",
    lines: [
      "Connect a channel of your Discord server, and what you finish and review is posted in it: the cover, your rating and a link.",
      "All it takes is the address of a webhook, which Discord gives you in your server's settings. Stop whenever you like.",
    ],
    links: [
      { label: "Connect a channel", href: "/settings/connections#discord" },
      { label: "Find friends", href: "/people" },
    ],
  },
  {
    id: "2026-12-25-shorter-pages",
    date: "2026-12-25",
    title: "Shorter pages on a phone",
    lines: [
      "When a friend logs a whole evening of games, Home shows it as one entry with its covers. Their reviews still stand by themselves.",
      "On a phone, shelves and reviews sit side by side: swipe to see the next. Your week comes right after what you're playing.",
      "A game's page starts with your saves and your friends', then its platforms, series and studio, and then the reviews.",
      "Settings is four short pages: Profile, Connections, Notifications and Account.",
    ],
    links: [
      { label: "Home", href: "/" },
      { label: "Friends' activity", href: "/feed" },
      { label: "Settings", href: "/settings" },
    ],
  },
  {
    id: "2026-12-25-year-ready",
    date: "2026-12-25",
    title: "On 1 January, your 2026",
    lines: [
      "When the year is over, a notification tells you that your year in games is ready to look back on and share, on your phone too.",
      "All of January, your Wrapped opens on the year that just ended.",
    ],
    links: [
      { label: "Your Wrapped so far", href: "me:/wrapped" },
      { label: "Notifications on your phone", href: "/settings/notifications" },
    ],
  },
  {
    id: "2026-12-25-playing-now",
    date: "2026-12-25",
    title: "I'm playing now",
    lines: [
      "Start the clock when you sit down to play and stop it when you get up: the session goes into your diary with its hours and the notes you took.",
      "It's made for consoles, which tell us nothing. What Steam or League of Legends see you play still arrives by itself.",
      "While it runs, the people you follow see what you're playing. You can turn that off next to the clock.",
    ],
    links: [{ label: "Start the clock", href: "/playing" }],
  },
  {
    id: "2026-12-25-sales",
    date: "2026-12-25",
    title: "Your wishlist, on sale",
    lines: [
      "See which games on your wishlist are cheaper on Steam right now, with your country's prices and until when.",
      "From then on we look every day, and tell you about the new ones in one notification, on your phone too.",
      "It's off until you ask for it, on your wishlist or in Settings.",
    ],
    links: [
      { label: "Your wishlist", href: "me:/queue?status=wishlist" },
      { label: "Settings", href: "/settings/notifications#sales" },
    ],
  },
  {
    id: "2026-12-25-series",
    date: "2026-12-25",
    title: "Every game of a series, in order",
    lines: [
      "Series have a page now: their games in the order they came out, what's next, and how many you've played.",
      "A game's page shows the rest of its series, and search finds series by name.",
      "The release calendar starts with the next games of the series you play, and your stats say which those are.",
    ],
    links: [
      { label: "The Legend of Zelda", href: "/series/the-legend-of-zelda" },
      { label: "Your stats", href: "me:/stats" },
    ],
  },
  {
    id: "2026-12-25-release-calendar",
    date: "2026-12-25",
    title: "A release calendar",
    lines: [
      "See what's coming out day by day and month by month, starting with the games most like the ones you love and those people wait for most.",
      "One tap puts a game on your wishlist, there and in Browse's Coming soon, and we'll tell you the day it's out.",
      "And go back in time: what came out the month you were born?",
    ],
    links: [{ label: "Open the calendar", href: "/releases" }],
  },
  {
    id: "2026-12-25-steam-wishlist",
    date: "2026-12-25",
    title: "Your Steam wishlist, here too",
    lines: [
      "With Steam connected, bring your wishlist with a tap: games that aren't out yet come too, and we'll tell you when they are.",
      "From then on, what you add there shows up here within a day, and what you buy moves to your queue.",
      "It never changes a game you've already given a status or logged.",
    ],
    links: [
      { label: "Bring it in Settings", href: "/settings/connections" },
      { label: "Your wishlist", href: "me:/queue?status=wishlist" },
    ],
  },
  {
    id: "2026-12-25-releases",
    date: "2026-12-25",
    title: "Hear when a game you're waiting for is out",
    lines: [
      "Put a game that isn't out yet on your wishlist, and we'll tell you the day it is, on your phone too if you turned that on.",
      "The front page counts the days for what's about to come out, and Coming soon says when each game does.",
      "Dates are truer: we ask Steam every day, so a delay shows up here, and a game that only has a year says the year.",
    ],
    links: [
      { label: "Coming soon", href: "/games?sort=upcoming" },
      { label: "Your wishlist", href: "me:/queue?status=wishlist" },
    ],
  },
  {
    id: "2026-12-25-start",
    date: "2026-12-25",
    title: "Fill your card in a minute",
    lines: [
      "Tap the covers of the games you've played and they're all in your library at once. The more you tap, the better we guess the next ones.",
      "Then rate them one after another: five are enough for us to suggest what to play next.",
      "New here? The front page now says where to start.",
    ],
    links: [{ label: "Pick games you've played", href: "/start" }],
  },
  {
    id: "2026-12-25-recommend",
    date: "2026-12-25",
    title: "Recommend a game to a friend",
    lines: [
      "“Recommend”, on a game's page or on a play you logged, tells the people who follow you why they should play it.",
      "They get a notification and find it at the top of For you. When they've played it, you hear about it.",
      "In Play together, tell whoever is missing a game that you'd play it with them.",
    ],
    links: [
      { label: "Play together", href: "/together" },
      { label: "For you", href: "/for-you" },
    ],
  },
  {
    id: "2026-12-25-together",
    date: "2026-12-25",
    title: "What can we play together?",
    lines: [
      "Pick one friend or up to seven, and see which games you all have and can play with each other.",
      "Choose how: co-op, online, on the same screen or against each other. You'll also see the games only one of you is missing, and some that would be new to everyone.",
      "Send the link around: it works for everyone in the group, and invites whoever isn't here yet.",
    ],
    links: [
      { label: "Play together", href: "/together" },
      { label: "Find friends", href: "/people" },
    ],
  },
  {
    id: "2026-12-25-labels",
    date: "2026-12-25",
    title: "Games say how they play again",
    lines: [
      "Alone, co-op, online, first person, cozy, open world: most games had lost their labels, and they're getting them back, the best known first.",
      "So Browse finds many more games by label, and “You might also like” knows better what a game is like.",
    ],
    links: [
      { label: "Co-op games", href: "/games?tag=co-op" },
      { label: "Browse games", href: "/games" },
    ],
  },
  {
    id: "2026-12-25-easier-to-use",
    date: "2026-12-25",
    title: "Easier with a keyboard, big letters or high contrast",
    lines: [
      "Moving with the Tab key no longer takes you behind the bars on small screens, and rows that scroll sideways follow you.",
      "Windows' high contrast shows ratings, charts and the option you chose, which it used to leave blank.",
      "Screen readers say each player's name once, and what every letter of the puzzle turned out to be.",
      "Nothing makes a page scroll sideways any more, however big the letters: not even a long link in a review.",
    ],
    links: [
      { label: "Browse games", href: "/games" },
      { label: "Today's puzzle", href: "/daily" },
    ],
  },
  {
    id: "2026-12-25-studios",
    date: "2026-12-25",
    title: "Every studio has its page",
    lines: [
      "Tap who made a game to see everything they've made or published, and how many of those games you've played.",
      "Search finds studios too, and your stats say which ones you play most.",
      "Other players' shelves also tell you how many of their games you've played.",
    ],
    links: [
      { label: "FromSoftware", href: "/studios/fromsoftware" },
      { label: "Your stats", href: "me:/stats" },
    ],
  },
  {
    id: "2026-12-25-wrapped",
    date: "2026-12-25",
    title: "Your 2026, ready to post",
    lines: [
      "Wrapped now makes a tall picture of your year for the stories of Instagram, WhatsApp and the like: look at it, share it or save it.",
      "The year's games stand in rows by the rating you gave them, and its numbers next to the year before's.",
      "At the end are the years of the people you follow. From December until the end of January, your own is a tap away on Home.",
    ],
    links: [
      { label: "Your Wrapped", href: "me:/wrapped" },
      { label: "Rate this year's games", href: "/rate" },
    ],
  },
  {
    id: "2026-12-25-steam-friends",
    date: "2026-12-25",
    title: "Find your Steam friends",
    lines: [
      "With Steam connected, Find friends shows which of your Steam friends are here, to follow them with a tap.",
      "Only friends who looked for theirs see each other, and you'll hear about it when one arrives. You can stop it whenever you like.",
      "We ask Steam for your list of friends when you press the button, and don't keep it.",
    ],
    links: [{ label: "Find friends", href: "/people" }],
  },
  {
    id: "2026-12-25-ratings",
    date: "2026-12-25",
    title: "Your games, by rating",
    lines: [
      "Every game you've rated on one page, a row for each rating, from five blocks down: a tier list that makes itself.",
      "It has its own picture to share, and everyone's is in their diary, beside their saves and sessions.",
    ],
    links: [
      { label: "Your games, by rating", href: "me:/ratings" },
      { label: "Rate more games", href: "/rate" },
    ],
  },
  {
    id: "2026-12-25-compare",
    date: "2026-12-25",
    title: "How close are your tastes?",
    lines: [
      "Open another player's profile to see how well your tastes match, in per cent, going by the games you've both rated.",
      "Compare them to see what you both love, what you don't agree on, and what each of you could play next.",
      "Send your own link around: a friend who has just joined rates a few of your games right there and sees your match.",
    ],
    links: [
      { label: "Who shares your taste?", href: "me:/compare" },
      { label: "Find friends", href: "/people" },
    ],
  },
  {
    id: "2026-12-25-rate",
    date: "2026-12-25",
    title: "Rate your games in a row",
    lines: [
      "The games you've played and never rated, one after another: tap a block and the next one comes up. The ones you played most go first.",
      "Made for a library that just arrived from Steam. The more you rate, the better your suggestions.",
      "Games you imported without dates are now at the end of your diary, instead of on the day you imported them.",
    ],
    links: [
      { label: "Rate your games", href: "/rate" },
      { label: "Your suggestions", href: "/for-you" },
    ],
  },
  {
    id: "2026-12-25-goals",
    date: "2026-12-25",
    title: "A goal for the year",
    lines: [
      "How many games will you finish in 2027? Set a goal and your memory card fills with their covers, one slot at a time. It turns to foil when you get there.",
      "See how the people you follow are doing with theirs, and share yours like any other card.",
    ],
    links: [{ label: "Set your goal", href: "/goals" }],
  },
  {
    id: "2026-12-25-notifications",
    date: "2026-12-25",
    title: "Notifications on your phone",
    lines: [
      "Turn them on in Settings to hear about likes, comments, replies and new followers as they happen, even with memcard closed.",
      "They work on Android and on computers, and on an iPhone once memcard is on your Home Screen (Share, then Add to Home Screen).",
    ],
    links: [{ label: "Turn them on", href: "/settings/notifications" }],
  },
  {
    id: "2026-12-25-shared-pages",
    date: "2026-12-25",
    title: "Links that open on what you shared",
    lines: [
      "A link to a shelf or to your Wrapped now opens right on it, with who made it in one line above, instead of your whole profile first.",
      "At the end of a shelf there are more by the same player.",
    ],
    links: [
      { label: "Shelves people made", href: "/shelves" },
      { label: "Your Wrapped", href: "me:/wrapped" },
    ],
  },
  {
    id: "2026-12-25-report-answers",
    date: "2026-12-25",
    title: "Hear back about what you report",
    lines: [
      "When you report something, a notification now tells you what the moderators decided, and again if they change their mind.",
      "There's room to say what's wrong, and a new reason for something illegal.",
      "If they hide something of yours, moderators can tell you why in their own words.",
    ],
    links: [
      { label: "How moderation works", href: "/guidelines#moderation" },
      { label: "Notifications", href: "/notifications" },
    ],
  },
  {
    id: "2026-12-24-for-you",
    date: "2026-12-24",
    title: "Picked for you",
    lines: [
      "The front page and the new For you page suggest games like the ones you rated highest, pinned or played most, and say which one each is like. They change a little every day.",
      "See what the people you follow loved and you haven't played.",
      "Queue a suggestion with one tap, or tell us it's not for you and it won't come back.",
      '"You might also like" on game pages now goes by what a game is really like, not just its genre.',
    ],
    links: [{ label: "For you", href: "/for-you" }],
  },
  {
    id: "2026-12-24-appeals",
    date: "2026-12-24",
    title: "Fairer moderation",
    lines: [
      "If moderators hide something of yours, the notification now opens a page that says what, why and what it changes.",
      "Think they got it wrong? Ask for another look from there, once per decision. A person reads it and answers.",
      "Accounts that keep breaking the rules can be suspended for a while. They keep their diary, but can't write in public, like or follow.",
    ],
    links: [
      { label: "How moderation works", href: "/guidelines#moderation" },
      { label: "Notifications", href: "/notifications" },
    ],
  },
  {
    id: "2026-12-24-hourly-sync",
    date: "2026-12-24",
    title: "Steam and League read every hour",
    lines: [
      "Connected accounts are now read every hour, day and night, so your Steam sessions keep their hours even on days you don't open memcard.",
      "Friends without an account see what you post, rate or put on a shelf right away, not a few minutes later.",
    ],
    links: [
      { label: "Connect Steam", href: "/settings/connections" },
      { label: "Your sessions", href: "me:/diary?view=sessions" },
    ],
  },
  {
    id: "2026-12-24-find-shelves",
    date: "2026-12-24",
    title: "Find other players' shelves, and keep some to yourself",
    lines: [
      "Browse now has a Shelves page: the most liked, the latest, and those by people you follow.",
      "Search it by a shelf's name, or by a game to see which shelves it's on.",
      "Home shows three shelves by other players, people you follow first.",
      "A shelf can be private, so only you see it: a list of presents, or one that isn't finished. Share it whenever you like.",
    ],
    links: [
      { label: "Shelves", href: "/shelves" },
      { label: "Your shelves", href: "me:/shelves" },
    ],
  },
  {
    id: "2026-12-24-shelf-likes-and-comments",
    date: "2026-12-24",
    title: "Likes and comments on shelves",
    lines: [
      "Like someone's shelf, or talk about it: suggest a game, argue about the ranking, say thanks.",
      "The shelf's owner gets a notification, and so do you when they answer.",
      "As on reviews, comments can be marked as spoilers, edited, deleted and reported.",
      "A shelf without a ranking or notes now shows its games as covers.",
    ],
    links: [
      { label: "Your shelves", href: "me:/shelves" },
      { label: "Browse games", href: "/games" },
    ],
  },
  {
    id: "2026-12-23-your-week",
    date: "2026-12-23",
    title: "Your week, notes on Steam sessions, and a new email address",
    lines: [
      "Home adds up your week: time per day, the games it went to, and how it compares with last week.",
      "Sessions that Steam logged can have your own note, and you can edit the notes of any session you logged.",
      "Change your account's email from Settings, also if you mistyped it when you joined.",
      "Many games without a description now show the start of their Wikipedia article.",
    ],
    links: [
      { label: "Your sessions", href: "me:/diary?view=sessions" },
      { label: "Settings", href: "/settings/account#data" },
    ],
  },
  {
    id: "2026-12-23-steam-sessions",
    date: "2026-12-23",
    title: "Steam sessions that log themselves, new avatars and a new profile",
    lines: [
      "Connect Steam and each time you play becomes a session: the game, the day and how long.",
      "Only you see at what hours you played.",
      "Your profile shows a calendar of the days you played and your latest sessions, and the diary has a Sessions view.",
      "18 redrawn pixel avatars, and new accounts no longer all start with the same one.",
      "When you disconnect Steam or League you can also remove what they brought in.",
    ],
    links: [
      { label: "Connect Steam", href: "/settings/connections" },
      { label: "Your sessions", href: "me:/diary?view=sessions" },
    ],
  },
  {
    id: "2026-12-22-friends",
    date: "2026-12-22",
    title: "Play along with your friends",
    lines: [
      "Find friends by name or handle, get suggestions, and see what everyone is playing right now.",
      "Game pages show how the people you follow rated the game and where they are with it, and there's a page with all their activity.",
      "The daily word puzzle has a keyboard that remembers your letters, a result you can share, and your friends' tries.",
    ],
    links: [
      { label: "Find friends", href: "/people" },
      { label: "Friends' activity", href: "/feed" },
      { label: "Today's puzzle", href: "/daily" },
    ],
  },
  {
    id: "2026-12-22-library",
    date: "2026-12-22",
    title: "Your whole library, however big",
    lines: [
      "Lists longer than 200 games used to stop there. Now they have pages, a count on every status and a search box.",
      "Games on your wishlist or queue show on Home when they're about to come out, with the date.",
      "Settings are grouped, with a menu, and you can sign out from there on a phone.",
    ],
    links: [
      { label: "Your games", href: "me:/queue" },
      { label: "Settings", href: "/settings" },
    ],
  },
  {
    id: "2026-12-09-assistant-account",
    date: "2026-12-09",
    title: "Let your assistant log games for you",
    lines: [
      "Connect Claude, ChatGPT or another assistant to your memcard account with the address thememcard.com/mcp/me.",
      "You sign in on memcard and choose what it can do: read your diary, or also log plays and set statuses.",
      "It never sees your email or password. Disconnect it any time in Settings.",
    ],
    links: [{ label: "Connected assistants", href: "/settings/connections#assistants" }],
  },
  {
    id: "2026-12-09-assistants",
    date: "2026-12-09",
    title: "Ask your AI assistant about any game on memcard",
    lines: [
      "Claude, ChatGPT and other assistants can now look up memcard's games, ratings and reviews when you ask them.",
      "Add memcard as a connector in your assistant with the address thememcard.com/mcp.",
      "Every game also has a light version for assistants: add .md to its address.",
    ],
    links: [{ label: "Try it with Hades", href: "/games/hades.md" }],
  },
  {
    id: "2026-11-02-play-log",
    date: "2026-11-02",
    title: "Log a play session in two taps",
    lines: [
      "The new Log button (the + in the middle of the tab bar on phones) asks what you played, when and for how long, and files it on the right playthrough, starting one if needed.",
      "Games you're in progress with are on Home with a + Session button, and the Log page keeps your play streak and this week's time.",
      "Sharing a save, a shelf or your profile sends its card as a picture with the link, and games without art get a label of their own.",
      "The daily puzzle shows on Home until you've played it or closed it for the day.",
    ],
    links: [
      { label: "Log a session", href: "/log" },
      { label: "Today's puzzle", href: "/daily" },
    ],
  },
  {
    id: "2026-10-23-privacy",
    date: "2026-10-23",
    title: "Privacy and community guidelines",
    lines: [
      "What we keep about you, who helps us run memcard and how long we keep it, in plain words.",
      "Guidelines for writing here: what isn't allowed, spoilers, and how reports and moderation work.",
      "Both are linked at the bottom of every page.",
    ],
    links: [
      { label: "Privacy", href: "/privacy" },
      { label: "Community guidelines", href: "/guidelines" },
    ],
  },
  {
    id: "2026-10-20-weekly-email",
    date: "2026-10-20",
    title: "A weekly email, if you want one",
    lines: [
      "Once a week: what's waiting in your notifications and what the people you follow played and reviewed.",
      "It's off until you turn it on, nothing is sent in a quiet week, and every email has an unsubscribe link.",
      "New accounts confirm their email address before posting reviews, comments or shelves.",
    ],
    links: [{ label: "Turn it on in Settings", href: "/settings/notifications#email" }],
  },
  {
    id: "2026-10-20-new-look",
    date: "2026-10-20",
    title: "A simpler logo, and smoother everything",
    lines: [
      "A cleaner memory-card mark and new lettering for memcard.",
      "Softer buttons, a status picker that pops, lists that rise in, and dialogs that slide up on phones.",
      "Lots of small fixes across the site, and pages that load a little less code.",
    ],
    links: [{ label: "Browse games", href: "/games" }],
  },
  {
    id: "2026-10-16-safety",
    date: "2026-10-16",
    title: "Reports and blocking",
    lines: [
      "You can report a review, a shelf or a profile, the same way as comments and community posts.",
      "Block someone from their profile and you stop seeing each other's reviews, comments, shelves and discussions. They aren't told.",
      "If a moderator hides something you wrote, you get a note saying why.",
    ],
    links: [{ label: "Blocked players in Settings", href: "/settings/account#blocked" }],
  },
  {
    id: "2026-10-16-front-page",
    date: "2026-10-16",
    title: "A front page for visitors",
    lines: [
      "People who aren't signed in now see what memcard is about: games popular this week, fresh reviews and shelves people made.",
      '"Popular this week" only says "this week" when enough people actually played.',
    ],
    links: [{ label: "Front page", href: "/" }],
  },
  {
    id: "2026-10-16-import-resolver",
    date: "2026-10-16",
    title: "Pick the games an import couldn't match",
    lines: [
      "After a CSV import, every game we couldn't find (or only nearly matched) gets a search so you can pick the right one, or skip it.",
      "The counts update as you go, and nothing you already chose is overwritten.",
    ],
    links: [{ label: "Import your games", href: "/settings/import" }],
  },
  {
    id: "2026-10-15-comments",
    date: "2026-10-15",
    title: "Comments on reviews",
    lines: [
      "Reply to someone's review, and get a notification when someone replies to yours.",
      "Comments can be reported, and hidden ones stay out of every count.",
    ],
    links: [{ label: "Browse games", href: "/games" }],
  },
  {
    id: "2026-10-15-shelves",
    date: "2026-10-15",
    title: "Shelves",
    lines: [
      "Make shelves of games — ranked or not — with a note for each one.",
      "Game pages show the shelves that feature them.",
    ],
    links: [
      { label: "Your shelves", href: "me:/shelves" },
      { label: "Browse games", href: "/games" },
    ],
  },
  {
    id: "2026-10-15-badges",
    date: "2026-10-15",
    title: "Badges",
    lines: [
      "Milestones for finishing games, writing reviews and keeping at it show up on your profile.",
    ],
    links: [
      { label: "Your badges", href: "me:/badges" },
      { label: "Browse games", href: "/games" },
    ],
  },
  {
    id: "2026-10-15-picker",
    date: "2026-10-15",
    title: "What should I play next?",
    lines: [
      "Can't choose from your queue? Pick a mood and memcard picks one game for you. Not feeling it? Roll again.",
    ],
    links: [{ label: "Pick a game", href: "/next" }],
  },
  {
    id: "2026-10-15-csv-import",
    date: "2026-10-15",
    title: "Bring your games from a spreadsheet",
    lines: [
      "Import any CSV — from Backloggd, a spreadsheet or another app — with a preview before anything is saved.",
      "Ratings out of 5, 10 or 100 are turned into memcard's half blocks.",
    ],
    links: [{ label: "Import your games", href: "/settings/import" }],
  },
  {
    id: "2026-10-15-your-data",
    date: "2026-10-15",
    title: "Your data, yours to take",
    lines: [
      "Download everything you've logged as one file, any time.",
      "You can also delete your account for good, after confirming your handle and password.",
    ],
    links: [{ label: "Your data in Settings", href: "/settings/account#data" }],
  },
  {
    id: "2026-10-15-likes",
    date: "2026-10-15",
    title: "Likes and an inbox",
    lines: [
      "Like a review you enjoyed. Its writer finds out in their inbox, along with new followers and community replies.",
    ],
    links: [{ label: "Your inbox", href: "/notifications" }],
  },
  {
    id: "2026-10-14-wrapped",
    date: "2026-10-14",
    title: "Wrapped: your year in games",
    lines: [
      "A look back at your year: what you played most, finished, rated highest and how it changed month to month.",
    ],
    links: [
      { label: "Your Wrapped", href: "me:/wrapped" },
      { label: "Browse games", href: "/games" },
    ],
  },
  {
    id: "2026-10-14-password-reset",
    date: "2026-10-14",
    title: "Forgot your password?",
    lines: [
      "Ask for a reset link by email. It works once, for an hour, and signs you out everywhere else.",
    ],
    links: [{ label: "Reset your password", href: "/forgot-password" }],
  },
  {
    id: "2026-10-14-share-cards",
    date: "2026-10-14",
    title: "Share cards and search engines",
    lines: [
      "Links to games, reviews and profiles now unfurl into a card with the cover, rating and an excerpt.",
      "A Share button opens your phone's share sheet, or copies the link.",
      "Game pages and reviews are easier for search engines to find.",
    ],
    links: [{ label: "Browse games", href: "/games" }],
  },
  {
    id: "2026-10-13-install",
    date: "2026-10-13",
    title: "Install memcard as an app",
    lines: [
      "Add memcard to your home screen and it opens full screen, like an app.",
      "Lose your connection and you get a friendly offline page instead of an error.",
    ],
    links: [{ label: "Front page", href: "/" }],
  },
];

export const roadmap: Record<RoadmapStage, RoadmapItem[]> = {
  next: [
    {
      title: "Covers for more games",
      body: "Many games that aren't on Steam still have no cover. We're connecting a source to fill them in.",
    },
  ],
  later: [
    {
      title: "A supporter tier",
      body: "Optional extras, like deeper stats and profile themes, for people who want to help pay for memcard. Your own history is never behind a paywall.",
    },
    {
      title: "An open API",
      body: "Your AI assistant can already read and log your diary. Next, the same for any other app or tool, with tokens you control.",
    },
    {
      title: "Phone apps",
      body: "memcard on the App Store and Google Play. Until then, add it to your home screen from the browser: it opens like an app, with notifications.",
    },
  ],
  notPlanned: [
    {
      title: "Epic Games Store and GOG libraries",
      body: "Neither has an official way to read your library. We'd have to pose as their launchers, which breaks their terms and could put your account at risk. We'll add them when they offer a real API; until then, a CSV import works.",
    },
    {
      title: "PlayStation, Xbox and Nintendo libraries",
      body: "There are no public APIs for player libraries, and the unofficial routes break their terms and break often.",
    },
    {
      title: "Selling your data",
      body: "Never. And nothing you've logged will ever be behind a paywall.",
    },
  ],
};

export const ROADMAP_STAGES: RoadmapStage[] = ["next", "later", "notPlanned"];

/** Newest first, whatever order entries were added in. */
export function sortedChangelog(entries: ChangelogEntry[] = changelog) {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * What the "New" dot compares with: the ids of every entry on the newest date,
 * so a second entry added on the same day counts as new wherever it sits.
 */
export function latestChangelogId(entries: ChangelogEntry[] = changelog) {
  const newest = sortedChangelog(entries)[0]?.date;
  if (!newest) return null;
  return entries
    .filter((entry) => entry.date === newest)
    .map((entry) => entry.id)
    .sort()
    .join(",");
}

/** Resolves `me:` links for a signed-in reader and drops them for visitors. */
export function resolveLinks(links: UpdateLink[], handle: string | null) {
  return links.flatMap((link) => {
    if (!link.href.startsWith("me:")) return [link];
    if (!handle) return [];
    return [{ ...link, href: `/u/${encodeURIComponent(handle)}${link.href.slice(3)}` }];
  });
}
