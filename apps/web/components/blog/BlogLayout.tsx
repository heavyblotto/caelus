import Link from "next/link";
import { getAdjacentPosts, getBlogPost, trackSlug } from "../../lib/blog";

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
          <nav className="blog-crumb" aria-label="Breadcrumb">
            <Link href="/blog">Blog</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/blog#${trackSlug(post.track)}`}>{post.track}</Link>
          </nav>
          <h1>{post.title}</h1>
          <p className="blog-lead">{post.description}</p>
          <div className="blog-meta">
            <span>{post.track}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={post.publishedAt}>{post.publishedAt}</time>
            {post.updatedAt ? (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Updated <time dateTime={post.updatedAt}>{post.updatedAt}</time>
                </span>
              </>
            ) : null}
            <span aria-hidden="true">·</span>
            <span>{post.readingMinutes} min read</span>
            <span aria-hidden="true">·</span>
            <span>{post.author}</span>
          </div>
        </header>

        <div className="blog-prose">{children}</div>

        <footer className="blog-footer">
          {post.related.length > 0 ? (
            <section className="blog-related" aria-label="Related pages">
              <h2>Related on ephemengine.com</h2>
              <ul className="link-rows">
                {post.related.map((item) => {
                  const external = item.href.startsWith("http");
                  return (
                    <li key={item.href}>
                      {external ? (
                        <a href={item.href} target="_blank" rel="noreferrer">
                          <span>{item.label}</span>
                          <span aria-hidden="true">↗</span>
                        </a>
                      ) : (
                        <Link href={item.href}>
                          <span>{item.label}</span>
                          <span aria-hidden="true">→</span>
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <nav className="blog-adjacent" aria-label="More essays">
            {previous ? (
              <Link href={`/blog/${previous.slug}`} className="blog-adjacent__link">
                <span className="blog-adjacent__dir">Previous essay</span>
                <span className="blog-adjacent__title">{previous.title}</span>
              </Link>
            ) : (
              <Link href="/blog" className="blog-adjacent__link">
                <span className="blog-adjacent__dir">Index</span>
                <span className="blog-adjacent__title">All essays</span>
              </Link>
            )}

            {next ? (
              <Link
                href={`/blog/${next.slug}`}
                className="blog-adjacent__link blog-adjacent__link--next"
              >
                <span className="blog-adjacent__dir">Next essay</span>
                <span className="blog-adjacent__title">{next.title}</span>
              </Link>
            ) : (
              <a
                href="/blog/rss.xml"
                className="blog-adjacent__link blog-adjacent__link--next"
              >
                <span className="blog-adjacent__dir">Subscribe</span>
                <span className="blog-adjacent__title">RSS feed</span>
              </a>
            )}
          </nav>

          <p className="blog-footer__rss">
            Follow new essays via <a href="/blog/rss.xml">RSS</a>, or browse{" "}
            <Link href="/notes">Build Notes</Link> and{" "}
            <Link href="/lab">Lab Notes</Link> for raw bug records and
            experiment receipts.
          </p>
        </footer>
      </article>
    </main>
  );
}
