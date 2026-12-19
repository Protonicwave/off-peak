# Off-Peak

Off-Peak tells people in Great Britain the cleanest time to use electricity. You enter the first half of your postcode and choose a job, such as a 2 hour wash, and the page opens with the answer: "Start at 11:30am tomorrow". The cleanest time is the one with the lowest carbon intensity, which is how much carbon dioxide is released for each unit of electricity used.

It is live at https://b5wdl7wff3lbmaexzfpuvrcmua0kprmx.lambda-url.eu-west-2.on.aws/. The next step is to publish a record of how accurate the forecasts were.

## Run it

You need [Node.js](https://nodejs.org/) 24 or later, [pnpm](https://pnpm.io/) and [Docker](https://www.docker.com/).

```
docker compose up -d --wait
pnpm install
pnpm build
pnpm start
```

Open http://localhost:3000. No account or key is needed.

On Windows, double-clicking `off-peak.bat` does all of this, including starting Docker Desktop.

To work on the page, leave `pnpm start` running and run `pnpm dev` beside it.

## Test it

```
pnpm check
pnpm test
pnpm test:browser
```

`pnpm test` needs the database running. `pnpm test:browser` needs Google Chrome installed.

## Put it on AWS

This creates public resources in your own AWS account, in the region that the [AWS command line](https://aws.amazon.com/cli/) is signed in to. In PowerShell:

```
$env:ALERT_EMAIL = "you@example.com"
pnpm cdk bootstrap
pnpm run deploy
```

The first command sets who is emailed if a month's bill passes one US cent, or if no forecast has been collected for six hours. AWS sends that address a link, and the second alert stays silent until it is clicked. `bootstrap` is needed once per account. `deploy` prints the address of the page.

## Main decisions

### Keep every forecast

Each forecast is stored with the time it was collected. The source publishes past figures, but they do not say how far ahead each one was forecast, so the only way to measure accuracy a day ahead is from our own copies. Accuracy can only be checked nationally, because the source publishes what really happened for Great Britain as a whole but not for each region. We therefore store the national forecast as well as the 14 regional ones.

### Treat a bad answer as no answer

If the source is slow, down, empty or sends something malformed, nothing is stored and the last good forecast stays in use. The page says how old it is, and the collector tries again after 5 minutes instead of the usual 30. On AWS it tries again after one minute, then two more, then waits for the next half hour.

### Answer from a short forecast

On 19 December 2026 the source reached about three hours ahead, although it advertises at least 96. The page answers from whatever there is and says how far it reaches.

### Keep washing and drying out of the night

Dorset and Wiltshire Fire and Rescue says [never to use washing machines or tumble dryers overnight](https://www.dwfire.org.uk/safety/safety-at-home/causes-of-fires/tumble-dryers-washing-machines), so these jobs stay between 7am and 11pm unless the visitor allows the night. This costs little. We took 255 evenings of [East Midlands figures](https://www.neso.energy/data-portal/regional-carbon-intensity-forecast) from December 2025 to December 2026 and looked for the cleanest two hours in the 48 hours after 6pm. On 46% of evenings they fell at least partly in the night, but staying in the daytime kept 89% of the average saving over starting at 6pm. The file has no figures from 24 July to 7 November 2026, so early autumn is missing.

### Say the answer in words, then show it on a straight strip

The sentence at the top is enough on its own. The strip below it is a plug-in timer unrolled, with one sliding tab for each half hour. It is straight because, when [92 people read daily patterns from round and straight charts](https://doi.org/10.1109/TVCG.2019.2934784), a straight 24-hour bar chart was the most accurate and the one they preferred.

### Work out the answer in the browser

Trying another time or length needs no request to the server, and a page that is already open keeps working from the forecast it has if the server stops.

### Store the data in DynamoDB

DynamoDB is a database that looks items up by key. That suits an app that only asks for the latest forecast for one area, and Amazon Web Services (AWS) has a free monthly allowance for it.

### Stay inside the free allowances on AWS

The page, its API and the collector run on AWS Lambda, which charges only while code is running. The database has a fixed capacity because its [free allowance](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Introduction.html) does not cover paying per request. Lambda serves the page itself, so there is no separate file hosting to pay for. The spending alert is created before anything that could cost money. The database is kept even if everything else is deleted, because past forecasts cannot be collected again.

## Credits

Forecasts come from the [Carbon Intensity API](https://carbonintensity.org.uk/) by the National Energy System Operator (NESO), used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `tests/past-forecast.json` is an extract of the same data.

The typeface is National Park, under the [SIL Open Font Licence](public/national-park-OFL.txt).

This project was built with AI. Claude wrote most of the code, tests and documentation, directed by Shlok Bhusal.
