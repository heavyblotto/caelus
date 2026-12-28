import Link from "next/link";
import Opener from "../../components/Opener";
import Section from "../../components/Section";
import BlogToy from "../../components/blog/BlogToy";
import EssayList from "../../components/blog/EssayList";
import { BLOG_POSTS, formatPostDate, trackSlug } from "../../lib/blog";
import { sampleEngine } from "../../lib/sample-chart";
import { pageMetadata } from "../../lib/seo";
import { SHADOW_START, shadowOnSlope } from "../../lib/slope-shadow";

export const metadata = pageMetadata({
  title: "Blog",
  description:
    "Engineering stories about orbital math, custom worlds, historical sky records, and ideas we tested in the lab, each with an interactive figure.",
  path: "/blog",
});

const FEATURED = BLOG_POSTS.find((post) => post.featured) ?? BLOG_POSTS[0];

export default function BlogIndexPage() {
  return (
    <main>
      <div className="landing blog-index">
        <Opener
          layout="split"
          title="Blog"
          lead="Engineering stories from building Caelus: orbital math, custom worlds, historical sky records, and ideas we tested and shelved. Start with how a simple stick shadow checks whether a photo's time and location add up."
          actions={
            <>
              <Link href={`/blog/${FEATURED.slug}`} className="btn btn-primary">
                Read the shadow essay
              </Link>
              <a href="/blog/rss.xml">Subscribe via RSS</a>
            </>
          }
          figure={
            <BlogToy
              id="shadow-compass"
              caption="An upright stick in Chamonix at 15:00 UT on 21 June 2026, shown from above and from the side. Tilt the hillside to see how the shadow length shifts."
              spec={{ initial: shadowOnSlope(sampleEngine, SHADOW_START.slopeDeg, SHADOW_START.aspectDeg) }}
              instrumentHref="/instruments/field-verifier"
              instrumentLabel="Check a photo in Field Verifier"
            />
          }
        />
        <Section title="Essays">
          <EssayList
            essays={[...BLOG_POSTS]
              .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
              .map((post) => ({
                slug: post.slug,
                title: post.title,
                description: post.description,
                track: post.track,
                trackId: trackSlug(post.track),
                published: post.publishedAt,
                date: formatPostDate(post.publishedAt),
                minutes: post.readingMinutes,
              }))}
          />
        </Section>
      </div>
    </main>
  );
}
