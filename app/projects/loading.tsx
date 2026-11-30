import { PageLoading } from "@/components/PageLoading";
import { PROJECTS_TITLE_SIZE } from "@/components/projects/projectsTitle";

export default function Loading() {
  return <PageLoading title="Projects" titleSize={PROJECTS_TITLE_SIZE} />;
}
