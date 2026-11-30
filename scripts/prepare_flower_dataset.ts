import { inspectFlowerDatasetStatus, prepareCuratedFlowerDataset } from '../src/lib/flowerDatasetPipeline';

const mode = process.argv.includes('--prepare') ? 'prepare' : 'status';

if (mode === 'prepare') {
  const result = prepareCuratedFlowerDataset();
  console.log(JSON.stringify(result, null, 2));
} else {
  const status = inspectFlowerDatasetStatus();
  console.log(JSON.stringify(status, null, 2));
}
