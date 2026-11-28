import {
  inspectPlantDocPathogenDataset,
  trainPathogenClassificationModel,
} from '../src/server/plantdocPathogenService.ts';

async function main() {
  const info = inspectPlantDocPathogenDataset();
  console.log('Inspecting PlantDoc Fungal/Bacterial Dataset:', JSON.stringify(info));
  const t0 = Date.now();
  const artifact = await trainPathogenClassificationModel();
  const secs = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`Specialized Pathogen Model trained in ${secs}s (${artifact.modelVersion}).`);
  console.log(
    `Classes: ${artifact.classes.length} | Train: ${artifact.trainSampleCount} | Test: ${artifact.testSampleCount}`
  );
  console.log(
    `Test Group Acc: ${(artifact.evaluation.groupAccuracy * 100).toFixed(1)}% | ` +
      `Pathogen Top-1: ${(artifact.evaluation.top1Accuracy * 100).toFixed(1)}% | ` +
      `Pathogen Top-3: ${(artifact.evaluation.top3Accuracy * 100).toFixed(1)}% | ` +
      `Fungal Recall: ${(artifact.evaluation.fungalDetectionAccuracy * 100).toFixed(1)}% | ` +
      `Bacterial Recall: ${(artifact.evaluation.bacterialDetectionAccuracy * 100).toFixed(1)}%`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
