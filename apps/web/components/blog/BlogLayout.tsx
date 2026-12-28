import Link from "next/link";
import { formatPostDate, getAdjacentPosts, getBlogPost, trackSlug } from "../../lib/blog";

export default function BlogLayout({
  slug,
  children,
}: {
  slug: string;
  children: React.ReactNode;
}) {
  const post = getBlogPost(slug);
  const { previous, next } = getAdjacentPosts(slug);

  if (!post) {
    return (
      <main className="container page blog-shell">
        <article className="blog-article">
          <div className="blog-prose">{children}</div>
        </article>
      </main>
    );
  }

  return (
    <main className="container page blog-shell">
      <article className="blog-article">
        <header className="blog-header">
          <Link href="/blog" className="back-link">
            <span aria-hidden="true">←</span> Blog
          </Link>
          <h1>{post.title}</h1>
          <p className="blog-lead">{post.description}</p>
          <div className="blog-meta">
            <time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</time>
            {post.updatedAt ? (
              <span>
                Updated <time dateTime={post.updatedAt}>{formatPostDate(post.updatedAt)}</time>
              </span>
            ) : null}
            <span>{post.readingMinutes} minute read</span>
            <Link href={`/blog#${trackSlug(post.track)}`}>{post.track}</Link>
          </div>
        </header>

        <div className="blog-prose">{children}</div>

        <footer className="blog-footer">
          {post.related.length > 0 ? (
            <section className="blog-related">
              <h2>Related pages</h2>
              <ul>
                {post.related.map((item) => (
                  <li key={item.href}>
                    {item.href.startsWith("http") ? (
                      <a href={item.href} target="_blank" rel="noreferrer">{item.label}</a>
                    ) : (
                      <Link href={item.href}>{item.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <nav className="neighbours" aria-label="More essays">
            {previous ? (
              <Link href={`/blog/${previous.slug}`} rel="prev">
                <span>Previous essay</span>
                <b>{previous.title}</b>
              </Link>
            ) : null}
            {next ? (
              <Link href={`/blog/${next.slug}`} rel="next" className="neighbours__next">
                <span>Next essay</span>
                <b>{next.title}</b>
              </Link>
            ) : null}
          </nav>

          <p className="blog-footer__rss">
            You can follow new posts via <a href="/blog/rss.xml">RSS</a>. Full bug write-ups live in{" "}
            <Link href="/how-it-was-built">How it was built</Link>, and experiment records live in <Link href="/lab">Lab notes</Link>.
          </p>
        </footer>
      </article>
    </main>
  );
}
