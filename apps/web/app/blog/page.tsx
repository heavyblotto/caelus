import Link from "next/link";
import { BLOG_POSTS, BLOG_TRACKS, trackSlug } from "../../lib/blog";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Blog",
  description:
    "Essays on deterministic astronomy, world simulation, historical sky records, and building software with AI agents under strict numerical verification.",
  path: "/blog",
});

export default function BlogIndexPage() {
  const featured = BLOG_POSTS.find((post) => post.featured) ?? BLOG_POSTS[0];

  return (
    <main className="container page blog-index">
      <header className="blog-masthead">
        <h1>Blog</h1>
        <p className="blog-lead">
          Essays on deterministic astronomy, world simulation, and building
          software with AI agents under strict numerical verification.
        </p>
        <div className="blog-masthead__actions">
          <nav className="blog-tracks" aria-label="Jump to track">
            {BLOG_TRACKS.map((track) => (
              <a key={track} href={`#${trackSlug(track)}`} className="blog-track-pill">
                {track}
              </a>
            ))}
          </nav>
          <a href="/blog/rss.xml" className="blog-rss-link">
            RSS feed
          </a>
        </div>
      </header>

      {featured ? (
        <section className="sheet blog-featured" aria-label="Featured essay">
          <div className="blog-featured__meta">
            <span>{featured.track}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={featured.publishedAt}>{featured.publishedAt}</time>
            <span aria-hidden="true">·</span>
            <span>{featured.readingMinutes} min read</span>
          </div>
          <h2>
            <Link href={`/blog/${featured.slug}`}>{featured.title}</Link>
          </h2>
          <p>{featured.description}</p>
          <Link href={`/blog/${featured.slug}`} className="btn btn-primary">
            Read essay →
          </Link>
        </section>
      ) : null}

      <section className="blog-ledger" aria-label="All essays">
        <h2>All essays</h2>
        <div className="table-scroll">
          <table className="rd blog-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Track</th>
                <th>Essay</th>
                <th className="r">Read</th>
              </tr>
            </thead>
            <tbody>
              {BLOG_POSTS.map((post) => (
                <tr key={post.slug}>
                  <td className="num blog-table__date">
                    <time dateTime={post.publishedAt}>{post.publishedAt}</time>
                  </td>
                  <td className="blog-table__track">{post.track}</td>
                  <td className="wrap blog-table__title">
                    <Link href={`/blog/${post.slug}`}>{post.title}</Link>
                    <span className="blog-table__desc">{post.description}</span>
                  </td>
                  <td className="r num blog-table__min">{post.readingMinutes} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="blog-by-track" aria-label="Essays by track">
        {BLOG_TRACKS.map((track) => {
          const posts = BLOG_POSTS.filter((post) => post.track === track);
          if (posts.length === 0) return null;
          return (
            <div key={track} id={trackSlug(track)} className="blog-track-section">
              <h2>{track}</h2>
              <ul className="link-rows">
                {posts.map((post) => (
                  <li key={post.slug}>
                    <Link href={`/blog/${post.slug}`}>
                      <span>
                        <strong>{post.title}</strong>
                        <span className="blog-row-meta">
                          <time dateTime={post.publishedAt}>{post.publishedAt}</time>
                          {" · "}
                          {post.readingMinutes} min read
                        </span>
                      </span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>
    </main>
  );
}
