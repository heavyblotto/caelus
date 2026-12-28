import BlogLayout from "../../../components/blog/BlogLayout";

export default function PostLayout({ children }: { children: React.ReactNode }) {
  return (
    <BlogLayout slug="plain-text-beat-our-neural-clock-adapter">
      {children}
    </BlogLayout>
  );
}
