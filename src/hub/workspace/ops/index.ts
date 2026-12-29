export { DEMO_BLACKBURN_LOGIC, DEMO_CIRCUIT, DEMO_PLOT_LOGIC, type IDemoLogicDoc } from '@/hub/workspace/ops/demo-logic'
export { copyProjectPath, deleteProject, moveProjectPath, renameProject } from '@/hub/workspace/ops/file-ops'
export {
  buildAgentReviewPrompt,
  parseLabReviewInput,
  resolveReviewRelPath,
  type ILabReviewComment,
  type ILabReviewRecord,
} from '@/hub/workspace/ops/lab-review'
