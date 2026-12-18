# Santa Sorted

Secret Santa for hostels: fair draws, private wishlists, AI gift ideas. Built on AWS for Winter Hacks.

## Run it locally

Needs Node 24 or newer, plus Java for the backend tests (they run against DynamoDB Local, so no AWS account is needed).

```
npm install
npm test        # draw logic and backend
npm run dev     # the website
```

The website shows "Backend not connected yet" until the AWS backend is deployed.

## Where things are

- `lib/draw` – the draw and dropout-repair algorithms
- `amplify` – the AWS backend: login, API, one Lambda, one DynamoDB table
- `src` – the React app
