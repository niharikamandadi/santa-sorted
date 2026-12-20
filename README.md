# Santa Sorted

**Fair draws. Private wishlists. Zero drama.**

A Secret Santa app for friend groups, hostels and teams. Built on AWS for Winter Hacks.

**Try it: https://santa-sorted.amplify.app**

| Group progress | Your gift, still wrapped | The reveal |
|---|---|---|
| ![A group page showing 4 of 6 people joined and 3 wishlists added](docs/images/group.png) | ![A wrapped gift box with the words Tap to open your gift](docs/images/wrapped.png) | ![A card reading You're Secret Santa for Priya, with a wishlist](docs/images/reveal.png) |

## The problem

Drawing paper slips works until someone picks their own name, gets their roommate, or drops out a week later. Fixing it by hand usually means one person sees the whole list, and then it isn't secret any more.

## What it does

1. **Create a group** with a budget, and share the invite link.
2. **Join** and add a private wishlist. Mark anyone you shouldn't be matched with, like a roommate or sibling.
3. **Draw names.** Nobody gets themselves, and off-limits pairs are respected in both directions.
4. **Open your gift** to see who you got and what they'd like. Nobody else's match is ever sent to you, even if you're the organiser.
5. **Ask your giftee a question.** They see it as from "Your Secret Santa" and can reply, without learning who you are.
6. **Count down to the day.** The organiser sets a gift exchange date, and everyone sees how long is left.
7. **Mark your gift as bought.** The organiser sees a total, like "3 of 5 gifts ready", but not whose.
8. **If someone drops out,** the app re-matches as few people as possible. Only the people affected are told.

## How it works

For the decisions behind this, what we rejected and the known limits, see the [design notes](docs/DESIGN.md).

```
React app (Amplify Hosting)
   |  signs in with Amazon Cognito and gets a token
   v
AWS AppSync (checks the token)
   v
AWS Lambda (every permission check, the draw, the re-match)
   v
Amazon DynamoDB (one table)
```

### A fair draw

The draw is a perfect matching between givers and receivers, where an edge means "this gift is allowed".

- **Can it be done?** Kuhn's algorithm checks whether any valid draw exists. If not, the organiser is told, without naming whose off-limits are in the way.
- **Is it fair?** The app shuffles everyone and starts again if any pair isn't allowed. Every valid draw is then equally likely. Using Kuhn's result directly would be quicker, but some draws would come up more often than others.

In the rare case that 10,000 shuffles all fail, it uses Kuhn's result, which is still valid.

### Dropouts

When someone leaves, their Santa has nobody to give to and their giftee has no Santa. A breadth-first search finds the shortest chain of swaps that joins the two, which changes the fewest people.

### Privacy

- The browser never reads the database. Every request goes through one Lambda, which takes your identity from the verified sign-in token and not from the request.
- The server sends you only your own lists and your own match, so there is nothing hidden in the page to find.
- Only the organiser is sent the number of gifts ready. A test checks that when someone marks a gift, nothing changes in any other member's data.
- In the chat, a giftee is sent only the messages, which side wrote each one, and a random chat ID. Message times aren't stored, because they could be a clue. If a dropout changes a match, the old chat is deleted.
- The draw is saved only if the group hasn't changed since it was read, so someone joining at that moment can't be left out.

The limit: whoever runs the AWS account can still open the database, including chats.

## Tested

48 automated tests cover the algorithms and the backend:

- The draw and the re-match are compared with brute force on small groups.
- A chi-square test checks that every valid draw is equally likely.
- The backend runs against DynamoDB Local, including 20 people joining at once and someone joining in the middle of a draw.
- For every pair in a test group, the giftee's chat is checked for their Santa's name or ID.

## Run it yourself

You need Node 24 or newer, and Java for the backend tests. The tests don't need an AWS account.

```
npm install
npm test
npm run dev
```

`npm run dev` opens the website using the live backend. To use your own, sign in to AWS and run `npx ampx sandbox --once`.

## Where things are

- `lib/draw`: the draw and re-match algorithms
- `amplify`: the backend (login, API, Lambda and table)
- `src`: the React app

## Built with

React, TypeScript and AWS Amplify, with Claude Code as the AI coding assistant.

## What's next

- Let members leave by themselves, and let organisers hand over a group
- Email people when names are drawn
- Separate test and live backends
