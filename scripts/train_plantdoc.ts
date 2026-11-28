import { trainAndEvaluatePlantDocModel } from '../src/server/plantdocModel.ts';

async function main() {
  console.log('Training BloomGuard PlantDoc classifier on data/plantdoc-dataset ...');
  const start = Date.now();
  const artifact = await trainAndEvaluatePlantDocModel();
  const elapsedSec = ((Date.now() - start) / 1000).toFixed(2);
  console.log(`Training completed in ${elapsedSec}s.`);
  console.log(`Classes: ${artifact.classes.length}`);
  console.log(`Train samples: ${artifact.trainSampleCount}, Test samples: ${artifact.testSampleCount}`);
  console.log(
    `Held-out Test Metrics -> Top-1: ${(artifact.evaluation.top1Accuracy * 100).toFixed(1)}% | Top-3: ${(artifact.evaluation.top3Accuracy * 100).toFixed(1)}% | Top-5: ${(artifact.evaluation.top5Accuracy * 100).toFixed(1)}% | Crop: ${(artifact.evaluation.cropAccuracy * 100).toFixed(1)}% | Condition: ${(artifact.evaluation.conditionAccuracy * 100).toFixed(1)}%`
  );
}

main().catch((err) => {
  console.error('PlantDoc training failed:', err);
  process.exit(1);
});
