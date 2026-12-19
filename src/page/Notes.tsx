export function Notes() {
  return (
    <div className="wrap notes">
      <section id="about">
        <h2>Cleanest is not always cheapest</h2>
        <p>Electricity is cleaner when more of it comes from wind, sun and nuclear, and dirtier when gas fills the gap. Off-Peak finds the stretch with the least carbon that is long enough for your job.</p>
        <p>It does not know your tariff. Unless your price changes through the day, moving a wash will not change your bill.</p>
        <p>Forecasts come from the <a href="https://carbonintensity.org.uk/">Carbon Intensity API</a> by NESO, used under <a href="https://creativecommons.org/licenses/by/4.0/">CC&nbsp;BY&nbsp;4.0</a>.</p>
      </section>
      <section id="accuracy">
        <h2>How often is it right?</h2>
        <p>There is no record yet. Off-Peak will keep every forecast it collects, compare the national ones with what happened, and publish the misses here as well as the hits.</p>
      </section>
    </div>
  );
}
