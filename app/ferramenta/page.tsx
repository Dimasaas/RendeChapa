import { requireUser } from "../lib/auth";
import OptimizerApp from "../optimizer-app";

export const dynamic = "force-dynamic";

export default async function ToolPage() {
  await requireUser("/ferramenta");
  return <OptimizerApp />;
}
