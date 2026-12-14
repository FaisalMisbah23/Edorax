import Link from "next/link";
import { Dot } from "@/components/brand/dot";
import { Wordmark } from "@/components/brand/wordmark";
import { CONTACT_EMAIL } from "@/lib/geo";
import { FEATURE_PAGES, featurePath } from "./feature-pages";
import { GUIDES, guidePath, type GuideContent } from "./guides";
import a from "./about-page.module.css";
import g from "./guide-page.module.css";

// The guides list (/guides) and one guide (/guides/<slug>). The page shell (header, sections,
// closing band, footer) reuses the about page styles so every marketing page looks the same.

function formatChecked(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const month = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1];
  return `${d} ${month} ${y}`;
}

function SourceRefs({ ids }: { ids: string[] }) {
  return (
    <span className={g.refs}>
      {ids.map((id) => (
        <a key={id} href={`#source-${id}`} className={g.ref} aria-label={`Source ${id}`}>
          {id}
        </a>
      ))}
    </span>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className={a.root}>
      <header className={a.header}>
        <div className={a.headerWrap}>
          <Link href="/" aria-label="Edorax home" className={a.logo}>
            <Wordmark tone="light" height={30} />
          </Link>
          <nav aria-label="Primary" className={a.nav}>
            <Link href="/catalog" className={a.navLink}>Courses</Link>
            <Link href="/guides" className={`${a.navLink} ${a.hideSm}`}>Guides</Link>
            <Link href="/labs" className={`${a.navLink} ${a.hideSm}`}>Labs</Link>
            <Link href="/login" className={a.navLink}>Sign in</Link>
            <Link href="/catalog" className={`${a.btnSmall} ${a.hideSm}`}>Browse courses</Link>
          </nav>
        </div>
      </header>
      {children}
      <footer className={a.footer}>
        <div className={a.footerWrap}>
          <Link href="/" aria-label="Edorax home">
            <Wordmark tone="dark" height={26} />
          </Link>
          <nav aria-label="Footer" className={a.footerNav}>
            <Link href="/about">About</Link>
            <Link href="/guides">Guides</Link>
            {FEATURE_PAGES.map((page) => (
              <Link key={page.slug} href={featurePath(page.slug)}>{page.name}</Link>
            ))}
            <Link href="/catalog">Courses</Link>
            <Link href="/labs">Labs</Link>
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export function GuidesIndex() {
  return (
    <Shell>
      <main id="main-content">
        <section className={a.hero}>
          <div className={g.heroWrap}>
            <div className={a.eyebrow}>Guides</div>
            <h1 className={a.h1}>
              Career guides for <span className={a.mark}>engineering roles</span>
            </h1>
            <p className={a.lead}>
              What a role really involves, what employers ask for in their own job postings, and which courses build each skill. Every fact links to the page it came from.
            </p>
          </div>
        </section>
        <section className={`${a.section} ${a.white}`} aria-label="All guides">
          <div className={a.wrap}>
            <ul className={g.guideList}>
              {GUIDES.map((guide) => (
                <li key={guide.slug}>
                  <Link href={guidePath(guide.slug)} className={g.guideCard}>
                    <span className={g.cardTag}>{guide.eyebrow}</span>
                    <h2 className={g.cardTitle}>{guide.name}</h2>
                    <p className={g.cardBody}>{guide.teaser}</p>
                    <span className={g.cardArrow}>Read the guide →</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>
    </Shell>
  );
}

export function GuidePage({ guide }: { guide: GuideContent }) {
  const checked = formatChecked(guide.checked);
  return (
    <Shell>
      <main id="main-content">
        <section className={a.hero}>
          <div className={g.heroWrap}>
            <nav aria-label="Breadcrumb" className={g.crumbs}>
              <Link href="/guides">Guides</Link> <span aria-hidden="true">/</span> <span>{guide.name}</span>
            </nav>
            <div className={a.eyebrow}>{guide.eyebrow}</div>
            <h1 className={a.h1}>
              {guide.headline} <span className={a.mark}>{guide.headlineMark}</span>
            </h1>
            <p className={a.lead}>{guide.lead[0]}</p>
            <p className={a.lead}>{guide.lead[1]}</p>
            <p className={a.note}>Sources read on {checked}. Job postings change often.</p>
            <div className={a.heroActions}>
              <a href="#path" className={a.btn}>See the learning path</a>
              <a href="#skills" className={a.btnGhost}>What postings ask for</a>
            </div>
          </div>
        </section>

        <section className={`${a.section} ${a.white}`} aria-labelledby="guide-what">
          <div className={a.wrap}>
            <div className={a.head}>
              <div className={a.eyebrow}>The job</div>
              <h2 id="guide-what" className={a.h2}>What a {guide.name} does</h2>
            </div>
            <ol className={a.principles}>
              {guide.whatItIs.map((item, i) => (
                <li key={item.title} className={a.principle}>
                  <span className={a.stepNum} aria-hidden="true">{i + 1}</span>
                  <h3 className={a.h3}>{item.title}</h3>
                  <p className={a.body}>
                    {item.body} <SourceRefs ids={item.sources} />
                  </p>
                </li>
              ))}
            </ol>
            <figure className={g.quote}>
              <blockquote>&ldquo;{guide.quote.text}&rdquo;</blockquote>
              <figcaption>
                {guide.quote.who} <SourceRefs ids={[guide.quote.source]} />
              </figcaption>
            </figure>
          </div>
        </section>

        <section className={a.section} aria-labelledby="guide-compare">
          <div className={a.wrap}>
            <div className={a.head}>
              <div className={a.eyebrow}>Not the same as</div>
              <h2 id="guide-compare" className={a.h2}>How it differs from nearby roles</h2>
            </div>
            <div className={g.tableWrap}>
              <table className={g.table}>
                <thead>
                  <tr>
                    <th scope="col">Role</th>
                    <th scope="col">Their focus</th>
                    <th scope="col">The {guide.name}</th>
                  </tr>
                </thead>
                <tbody>
                  {guide.compare.map((row) => (
                    <tr key={row.role}>
                      <th scope="row">{row.role}</th>
                      <td>{row.focus}</td>
                      <td>
                        {row.fde} <SourceRefs ids={row.sources} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section id="skills" className={`${a.section} ${a.white}`} aria-labelledby="guide-skills">
          <div className={a.wrap}>
            <div className={a.head}>
              <div className={a.eyebrow}>From real job postings</div>
              <h2 id="guide-skills" className={a.h2}>What employers ask for</h2>
              <p className={a.line}>{guide.skills.intro}</p>
            </div>
            <ul className={g.bars}>
              {guide.skills.rows.map((row) => (
                <li key={row.skill} className={g.bar}>
                  <div className={g.barHead}>
                    <span className={g.barSkill}>{row.skill}</span>
                    <span className={g.barCount}>
                      {row.count} of {guide.skills.total}
                    </span>
                  </div>
                  <div className={g.barTrack} aria-hidden="true">
                    <span className={g.barFill} style={{ width: `${(row.count / guide.skills.total) * 100}%` }} />
                  </div>
                  <p className={g.barNote}>{row.note}</p>
                </li>
              ))}
            </ul>
            <p className={a.body}>{guide.skills.outro}</p>

            <h3 className={`${a.h3} ${g.subHead}`}>Pay stated in postings</h3>
            <p className={a.body}>{guide.pay.intro}</p>
            <div className={g.tableWrap}>
              <table className={g.table}>
                <thead>
                  <tr>
                    <th scope="col">Posting</th>
                    <th scope="col">Range as written</th>
                    <th scope="col">Location</th>
                  </tr>
                </thead>
                <tbody>
                  {guide.pay.rows.map((row) => (
                    <tr key={row.role}>
                      <th scope="row">
                        {row.role} <SourceRefs ids={[row.source]} />
                      </th>
                      <td>{row.range}</td>
                      <td>{row.where}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={a.body}>{guide.pay.outro}</p>
          </div>
        </section>

        <section className={a.section} aria-labelledby="guide-in">
          <div className={a.wrap}>
            <div className={a.head}>
              <div className={a.eyebrow}>Getting in</div>
              <h2 id="guide-in" className={a.h2}>What to work on first</h2>
            </div>
            <ul className={g.checks}>
              {guide.gettingIn.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </section>

        <section id="path" className={`${a.section} ${a.white}`} aria-labelledby="guide-path">
          <div className={a.wrap}>
            <div className={a.head}>
              <div className={a.eyebrow}>Learning path</div>
              <h2 id="guide-path" className={a.h2}>Courses that build each skill</h2>
              <p className={a.line}>{guide.path.intro}</p>
            </div>
            <ol className={g.stages}>
              {guide.path.stages.map((stage) => (
                <li key={stage.title} className={g.stage}>
                  <h3 className={a.h3}>{stage.title}</h3>
                  <p className={g.stageLine}>{stage.line}</p>
                  <ul className={g.courses}>
                    {stage.courses.map((course) => (
                      <li key={course.slug}>
                        <Link href={course.href ?? `/catalog/${course.slug}`} className={g.course}>
                          <span className={g.courseTitle}>{course.title}</span>
                          <span className={g.courseWhy}>{course.why}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={a.section} aria-labelledby="guide-gaps">
          <div className={a.wrap}>
            <div className={a.head}>
              <div className={a.eyebrow}>Not on Edorax yet</div>
              <h2 id="guide-gaps" className={a.h2}>Skills to learn elsewhere for now</h2>
              <p className={a.line}>{guide.gaps.intro}</p>
            </div>
            <ul className={g.gaps}>
              {guide.gaps.items.map((gap) => (
                <li key={gap.title} className={g.gap}>
                  <h3 className={a.h3}>{gap.title}</h3>
                  <p className={a.body}>{gap.why}</p>
                  {gap.resource ? (
                    <a href={gap.resource.href} target="_blank" rel="noopener noreferrer" className={a.inlineLink}>
                      {gap.resource.label} →
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={`${a.section} ${a.white}`} aria-labelledby="guide-faq">
          <div className={a.wrap}>
            <div className={a.head}>
              <div className={a.eyebrow}>Questions</div>
              <h2 id="guide-faq" className={a.h2}>Common questions</h2>
            </div>
            <div className={g.faq}>
              {guide.questions.map(([q, answer]) => (
                <details key={q} className={g.faqItem}>
                  <summary>{q}</summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={a.section} aria-labelledby="guide-sources">
          <div className={a.wrap}>
            <div className={a.head}>
              <div className={a.eyebrow}>Sources</div>
              <h2 id="guide-sources" className={a.h2}>Where these facts come from</h2>
              <p className={a.line}>Read on {checked}. Job postings are taken down and changed often.</p>
            </div>
            <ol className={g.sources}>
              {guide.sources.map((src) => (
                <li key={src.id} id={`source-${src.id}`}>
                  <span className={g.sourceId}>{src.id}</span>{" "}
                  <a href={src.href} target="_blank" rel="noopener noreferrer nofollow">
                    {src.label}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={a.final}>
          <div className={a.finalWrap}>
            <div>
              <h2 className={a.finalTitle}>{guide.closing.title}</h2>
              <p className={a.finalLine}>{guide.closing.line}</p>
              <div className={a.finalActions}>
                <Link href="/catalog" className={a.btnYellow}>Browse courses</Link>
                <Link href="/guides" className={a.btnLightGhost}>All guides</Link>
              </div>
            </div>
            <span className={a.finalDot} aria-hidden="true">
              <Dot mood="cheer" size={148} />
            </span>
          </div>
        </section>
      </main>
    </Shell>
  );
}
