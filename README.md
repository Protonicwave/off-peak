# Off-Peak

Off-Peak tells people in Great Britain the cleanest time to use electricity. You enter the first half of your postcode and choose a job, such as a 2 hour wash, and the page opens with the answer: "Start at 11:30am tomorrow". The cleanest time is the one with the lowest carbon intensity, which is how much carbon dioxide is released for each unit of electricity used.

It is live at https://b5wdl7wff3lbmaexzfpuvrcmua0kprmx.lambda-url.eu-west-2.on.aws/. The page also publishes how each evening's suggestion turned out.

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

The first command sets who is emailed if a month's bill passes one US cent, or if the forecasts have been missing or short for six hours. AWS sends that address a link, and the second alert stays silent until it is clicked. `bootstrap` is needed once per account. `deploy` prints the address of the page.

## Main decisions

### Keep every forecast

Each forecast is stored with the time it was collected. The source publishes past figures, but they do not say how far ahead each one was forecast, so the only way to measure accuracy a day ahead is from our own copies. Accuracy can only be checked nationally, because the source publishes what really happened for Great Britain as a whole but not for each region. We therefore store the national forecast as well as the 14 regional ones.

### Judge the suggestion, not the numbers

The accuracy record takes what Off-Peak would have said at 6pm each evening for a 2 hour daytime wash, and compares it with starting at 6pm and with the best possible start. That is the choice a visitor makes, so it says more than an average error in grams. Evenings with no answer are listed too.

### Treat a bad answer as no answer

If the source is slow, down, empty or sends something malformed, nothing is stored and the last good forecast stays in use. The page says how old it is, and the collector tries again after 5 minutes instead of the usual 30. On AWS it tries again after one minute, then two more, then waits for the next half hour.

### Answer from a short forecast

On 19 December 2026 the source reached about three hours ahead, although it advertises at least 96. The page answers from whatever there is and says how far it reaches.

### Fall back on wind and solar

The source's forecast stopped updating twice in the eight days to 19 December 2026, and the second time it ran out. Elexon's forecast of wind and solar power comes from a separate service, so Off-Peak goes by that whenever it reaches further. It covers tomorrow at most, so a healthy 48 hour carbon forecast always wins.

We tested it on 302 evenings from December 2025 to December 2026, choosing a 2 hour daytime slot at 6pm and judging it by the national carbon figures. It kept 86% of the saving that a perfect forecast would have made over starting at 6pm. Subtracting it from forecast demand kept 82%. Octopus Agile prices kept 90%, but did worse than 6pm on 6% of evenings against 3%. The backup cannot say how much carbon a start saves, so the page gives its wind and solar power as a multiple of what there is now. It covers Great Britain as a whole.

### Treat a short forecast as a fault

A forecast that has stopped updating still looks valid until it runs out. The collector stores it but reports a failure once it covers less than 42 of its 48 hours, so the alert comes about 12 hours after the updates stop instead of two days.

### Keep washing and drying out of the night

Dorset and Wiltshire Fire and Rescue says [never to use washing machines or tumble dryers overnight](https://www.dwfire.org.uk/safety/safety-at-home/causes-of-fires/tumble-dryers-washing-machines), so these jobs stay between 7am and 11pm unless the visitor allows the night. This costs little. We took 255 evenings of [East Midlands figures](https://www.neso.energy/data-portal/regional-carbon-intensity-forecast) from December 2025 to December 2026 and looked for the cleanest two hours in the 48 hours after 6pm. On 46% of evenings they fell at least partly in the night, but staying in the daytime kept 89% of the average saving over starting at 6pm. The file has no figures from 24 July to 7 November 2026, so early autumn is missing.

### Say the answer in words, then show it as one hill

The controls are the question and the headline answers it. That is enough on its own. An earlier version put the controls inside a sentence, where they looked like links. The hill below shows why: higher is always cleaner, whether Off-Peak is going by carbon or by wind and solar. Earlier versions drew carbon as bars, where shorter was better until the backup took over and taller was.

The hill is a straight line of time because, when [92 people read daily patterns from round and straight charts](https://doi.org/10.1109/TVCG.2019.2934784), a straight 24-hour bar chart was the most accurate and the one they preferred. A phone shows 24 hours of it at a time, because a 2 hour job would otherwise be about 16 pixels wide and hard to drag.

A button for each day gives that day's best start. It moves the hill on a phone too, so there is no separate control for that.

### Keep the detail behind one button

People who work with energy want grams, a scale and the fuel mix, and most visitors do not. "Show the detail" adds those figures below the same answer. We chose that over beginner and professional modes, which would make people rate themselves, and the Nielsen Norman Group [advises against more than two levels](https://www.nngroup.com/articles/progressive-disclosure/). In the detail, lower carbon is drawn lower, as professionals expect, so that chart runs the opposite way to the hill and says so.

### Work out the answer in the browser

Trying another time or length needs no request to the server, and a page that is already open keeps working from the forecast it has if the server stops.

### Store the data in DynamoDB

DynamoDB is a database that looks items up by key. That suits an app that only asks for the latest forecast for one area, and Amazon Web Services (AWS) has a free monthly allowance for it.

### Stay inside the free allowances on AWS

The page, its API and the collector run on AWS Lambda, which charges only while code is running. The database has a fixed capacity because its [free allowance](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Introduction.html) does not cover paying per request. Lambda serves the page itself, so there is no separate file hosting to pay for. The spending alert is created before anything that could cost money. The database is kept even if everything else is deleted, because past forecasts cannot be collected again.

## Credits

Forecasts come from the [Carbon Intensity API](https://carbonintensity.org.uk/) by the National Energy System Operator (NESO), used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `tests/past-forecast.json` and `tests/past-mix.json` are extracts of the same data.

The backup forecast comes from [Elexon](https://bmrs.elexon.co.uk/). Contains BMRS data © Elexon Limited copyright and database right 2026, used under [its licence](https://www.elexon.co.uk/data/balancing-mechanism-reporting-agent/copyright-licence-bmrs-data/).

The typeface is National Park, under the [SIL Open Font Licence](public/national-park-OFL.txt).

This project was built with AI. Claude wrote most of the code, tests and documentation, directed by Shlok Bhusal.
