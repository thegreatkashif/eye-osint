export default function AboutPage() {
  return (
    <article className="page">
      <header className="page-head">
        <h1>About EYE</h1>
        <p>EYE is a self-hosted workspace for recording cases and reviewing evidence.</p>
      </header>
      <section className="card stack">
        <h2>Reading an evidence record</h2>
        <p>Each record can carry the original source, collector and collection time.
          Choose Verify integrity on a saved artifact to compare its bytes with the recorded SHA-256 hash.</p>
        <p>A matching hash confirms the saved bytes match that digest. Assess the source
          and corroborate its claims separately before drawing a conclusion.</p>
        <a className="link" href="https://github.com/thegreatkashif/eye-osint">Project source and setup guide</a>
      </section>
    </article>
  );
}
