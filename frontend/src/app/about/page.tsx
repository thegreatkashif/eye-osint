export default function AboutPage() {
  return (
    <article className="page">
      <header className="page-head">
        <span className="eyebrow">EYE / RESEARCH WORKSPACE</span>
        <h1>About EYE</h1>
        <p>Local-first public-source research and evidence management.</p>
      </header>
      <section className="card">
        <h2>Read evidence, not assumptions</h2>
        <p>Each record can carry a source, collector and collection time. A matching SHA-256 hash verifies that saved bytes match a recorded digest, not that a claim is true. Independently corroborate original sources.</p>
        <p>Use only authorized material and public sources. EYE does not identify people from photographs, track personal movements, or generate identity dossiers.</p>
      </section>
      <section className="card">
        <h2>Local by design</h2>
        <p>Case and evidence searches run against records saved in the configured database. They do not call a search engine. The current service is intended for localhost, not public multi-user operation.</p>
        <a className="link" href="https://github.com/thegreatkashif/eye-osint">Project source, setup and security guidance →</a>
      </section>
    </article>
  );
}
