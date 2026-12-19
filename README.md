# Off-Peak

Off-Peak tells people in Great Britain the cleanest time to use electricity. You give it the first half of a postcode and a job, such as a 2 hour wash, and it answers in one sentence: "Start at 11:30am tomorrow". Cleanest means the lowest carbon intensity, the carbon dioxide released for each unit of electricity used.

It runs on a laptop for now. Hosting and a public record of how accurate the forecasts were come next.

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

## Main decisions

**Every forecast is kept with the time it was collected.** The source's past figures do not say how far ahead they were forecast, so accuracy a day ahead can only be measured from our own copies. Regional data has no measured figures to compare with, so the national forecast is stored as well.

**A bad answer from the source is treated as no answer.** A response that is late, empty, malformed or has gaps is not stored. The last good forecast stays, the page gives its age, and the collector tries again after 5 minutes instead of 30.

**A short forecast is still a forecast.** On 19 December 2026 the source reached about three hours ahead instead of the advertised 96. The page answers from what there is and says how far it reaches.

**Washing and drying stay out of the night unless the visitor allows it.** Fire services warn against running these machines while people sleep. In a check of 255 evenings of East Midlands data, the cleanest two hours fell at least partly between 11pm and 7am on 46% of them. Keeping to daytime still kept 89% of the carbon saving.

**The answer is a sentence, and the chart is a plug-in timer unrolled.** The sentence stands alone. The strip of sliding tabs borrows a familiar object, and is straight because published research found people read straight daily charts more accurately than round ones.

**The calculation runs in the browser.** Trying another time or length needs no request, and the page keeps working from the forecast it has if the server goes away.

**DynamoDB holds the data.** The app only ever asks for the latest forecast for one area, which suits a key-value store, and AWS has a free monthly allowance for it.

## Credits

Forecasts come from the [Carbon Intensity API](https://carbonintensity.org.uk/) by the National Energy System Operator (NESO), used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `tests/past-forecast.json` is an extract of the same data.

The typeface is National Park, under the [SIL Open Font Licence](public/national-park-OFL.txt).

This project was built with the help of AI: Claude wrote most of the code, tests and documentation, directed by Shlok Bhusal.
