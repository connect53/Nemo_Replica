import type {
  GuidelineRule,
  InboxTask,
  ProductRecord,
  SeedColumn,
} from '../types/nemo';
import { normalizeVerticalKey } from '../db/guidelinesDb';

export const SAMPLE_COLUMNS: SeedColumn[] = [
  { key: 'Image0', name: 'image', category: 'Image', rawCategory: 'Info', editable: false, isImage: true },
  { key: 'Image1', name: 'image_back', category: 'Image', rawCategory: 'Info', editable: false, isImage: true },
  { key: 'Comments', name: 'Comments', category: 'Info', rawCategory: 'Info', editable: true, isImage: false, isComments: true },
  { key: 'Vertical', name: 'vertical', category: 'ID', rawCategory: 'ID', editable: true, isImage: false },
  { key: 'brand', name: 'brand', category: 'ID', rawCategory: 'ID', editable: true, isImage: false },
  { key: 'style_code', name: 'style_code', category: 'ID', rawCategory: 'ID', editable: true, isImage: false },
  { key: 'ideal_for', name: 'ideal_for', category: 'MND', rawCategory: 'MND', editable: true, isImage: false },
  { key: 'color', name: 'color', category: 'MND', rawCategory: 'MND', editable: true, isImage: false },
  { key: 'fabric', name: 'material_fabric', category: 'MND', rawCategory: 'MND', editable: true, isImage: false },
  { key: 'back_type', name: 'back_type', category: 'GTH', rawCategory: 'GTH', editable: true, isImage: false },
  { key: 'silver_purity', name: 'silver_purity', category: 'GTH', rawCategory: 'GTH', editable: true, isImage: false },
  { key: 'metal_purity', name: 'metal_purity', category: 'GTH', rawCategory: 'GTH', editable: true, isImage: false },
  { key: 'occasion', name: 'occasion', category: 'GTH', rawCategory: 'GTH', editable: true, isImage: false },
  { key: 'wash_care', name: 'care_instructions', category: 'GTH', rawCategory: 'GTH', editable: true, isImage: false },
  { key: 'description', name: 'description', category: 'GTH', rawCategory: 'GTH', editable: true, isImage: false },
  { key: 'keywords', name: 'keywords', category: 'GTH', rawCategory: 'GTH', editable: true, isImage: false },
  { key: 'Request ID', name: 'Request ID', category: 'Info', rawCategory: 'Info', editable: false, isImage: false },
  { key: 'FSN', name: 'FSN', category: 'Info', rawCategory: 'Info', editable: false, isImage: false },
  { key: 'Seller ID', name: 'Seller ID', category: 'Info', rawCategory: 'Info', editable: false, isImage: false },
  { key: 'Feed ID', name: 'Feed ID', category: 'Info', rawCategory: 'Info', editable: false, isImage: false },
  { key: 'product_id', name: 'product_id', category: 'Info', rawCategory: 'Info', editable: false, isImage: false },
];

function cloneScopeMap(
  src?: Record<string, Record<string, boolean>>
): Record<string, Record<string, boolean>> {
  if (!src) return {};
  const out: Record<string, Record<string, boolean>> = {};
  for (const [k, v] of Object.entries(src)) {
    out[k] = { ...v };
  }
  return out;
}

function buildProduct(
  id: string,
  meta: {
    taskId: string;
    requestId: string;
    fsn: string;
    sellerId: string;
    feedId: string;
    namespace: string;
    type: string;
    vertical: string;
    tags: string;
    mlFlagsByScope?: Record<string, Record<string, boolean>>;
  },
  values: Record<string, string>
): ProductRecord {
  const initialMlFlags = cloneScopeMap(meta.mlFlagsByScope);
  return {
    id,
    taskId: meta.taskId,
    requestId: meta.requestId,
    fsn: meta.fsn,
    sellerId: meta.sellerId,
    feedId: meta.feedId,
    namespace: meta.namespace,
    type: meta.type,
    vertical: meta.vertical,
    tags: meta.tags,
    completed: false,
    lastStep: 'Step1 QC',
    originalValues: { ...values },
    savedValues: { ...values },
    currentValues: { ...values },
    failuresByScope: cloneScopeMap(initialMlFlags),
    savedFailuresByScope: cloneScopeMap(initialMlFlags),
    mlFlagsByScope: initialMlFlags,
    aptSeconds: 0,
  };
}

export function createSampleInboxTasks(): InboxTask[] {
  return [
    {
      id: 'TASK-EAR-01',
      feedId: 'REQ19AQNOI6H3QTL8A',
      priority: 'P0',
      type: 'CREATE_QC',
      listingSize: 1,
      tenant: 'xif0q',
      group: 'BERG_autoqc',
      tag: 'P0',
      verticalSummary: 'earring',
      defaultStage: 'Step1 QC',
    },
    {
      id: 'TASK-JNS-02',
      feedId: 'REQ19AQNOI6H9JNS01',
      priority: 'P0',
      type: 'CREATE_QC',
      listingSize: 2,
      tenant: 'xif0q',
      group: 'BERG_autoqc',
      tag: 'P0',
      verticalSummary: 'jeans',
      defaultStage: 'Step1 QC',
    },
    {
      id: 'TASK-DED-03',
      feedId: 'REQ19AQNOI6H9DED03',
      priority: 'P1',
      type: 'EDIT_QC',
      listingSize: 1,
      tenant: 'flipkart_apparel',
      group: 'BERG_dedup',
      tag: 'Brand_Approval',
      verticalSummary: 'jeans',
      defaultStage: 'Edit_QC',
    },
  ];
}

export function createSampleProducts(): ProductRecord[] {
  return [
    buildProduct(
      'ERGHRWDFDEKN8H3X',
      {
        taskId: 'TASK-EAR-01',
        requestId: 'REQ19AQNOI6H3QTL8A',
        fsn: 'ERGHRWDFDEKN8H3X',
        sellerId: '59e34b8c4ef44c9f',
        feedId: 'REQ19AQNOI6H3QTL8A',
        namespace: 'xif0q',
        type: 'CREATE_QC',
        vertical: 'earring',
        tags: 'xif0q, earring, slm, TIER1, 59e34b8c4ef44c9f',
        mlFlagsByScope: {
          'Step1 QC::Universal guideline': {
            keywords: true,
          },
        },
      },
      {
        Image0: '/src/assets/images/sample_earring_pair_1795859984258.jpg',
        Image1: '/src/assets/images/sample_earring_detail_1795859984338.jpg',
        Comments: 'abusing brand: addidas in keywords',
        Vertical: 'earring',
        brand: 'Zaveri Pearls',
        style_code: 'ZP-JHM-209',
        ideal_for: 'Women, Girls',
        color: 'Gold, Pearl White',
        fabric: 'Alloy, Gold-plated',
        back_type: 'NEW',
        silver_purity: '0',
        metal_purity: '0.1',
        occasion: 'Wedding & Festive',
        wash_care: 'Wipe with dry cloth, keep away from perfume',
        description:
          'Traditional gold-plated jhumka drop earrings embellished with pearl clusters and ruby-emerald stones.',
        keywords: 'gold jhumka earrings, addidas style drops, festive wear',
        'Request ID': 'REQ19AQNOI6H3QTL8A',
        FSN: 'ERGHRWDFDEKN8H3X',
        'Seller ID': '59e34b8c4ef44c9f',
        'Feed ID': 'REQ19AQNOI6H3QTL8A',
        product_id: 'ERGHRWDFDEKN8H3X',
      }
    ),
    buildProduct(
      'JEAG8K92XYZ1201',
      {
        taskId: 'TASK-JNS-02',
        requestId: 'REQ19AQNOI6H9JNS01',
        fsn: 'JEAG8K92XYZ1201',
        sellerId: '44819a7c2d019b12',
        feedId: 'REQ19AQNOI6H9JNS01',
        namespace: 'xif0q',
        type: 'CREATE_QC',
        vertical: 'jeans',
        tags: 'xif0q, jeans, apparel, TIER1, 44819a7c2d019b12',
        mlFlagsByScope: {
          'Step1 QC::Primary Color Must Match Product Image': {
            color: true,
          },
        },
      },
      {
        Image0: '/src/assets/images/sample_jeans_front_1795859983265.jpg',
        Image1: '/src/assets/images/sample_jeans_back_1795859983720.jpg',
        Comments: "ML Alert: color 'Light Blue' mismatches dark indigo Image0",
        Vertical: 'jeans',
        brand: 'DENIM CO.',
        style_code: 'DNM-SLM-001',
        ideal_for: 'Men & Boys',
        color: 'Light Blue',
        fabric: 'denim cotton mix',
        back_type: 'NA',
        silver_purity: 'NA',
        metal_purity: 'NA',
        occasion: 'Casual Wear',
        wash_care: 'Machine wash',
        description: 'Best dark blue mens jeans slim fit high quality 100% guarantee',
        keywords: 'mens slim jeans, dark blue denim, casual trousers',
        'Request ID': 'REQ19AQNOI6H9JNS01',
        FSN: 'JEAG8K92XYZ1201',
        'Seller ID': '44819a7c2d019b12',
        'Feed ID': 'REQ19AQNOI6H9JNS01',
        product_id: 'JEAG8K92XYZ1201',
      }
    ),
    buildProduct(
      'JEAG8K92XYZ1209',
      {
        taskId: 'TASK-JNS-02',
        requestId: 'REQ19AQNOI6H9JNS02',
        fsn: 'JEAG8K92XYZ1209',
        sellerId: '44819a7c2d019b12',
        feedId: 'REQ19AQNOI6H9JNS01',
        namespace: 'xif0q',
        type: 'CREATE_QC',
        vertical: 'jeans',
        tags: 'xif0q, jeans, apparel, TIER2, 44819a7c2d019b12',
      },
      {
        Image0: '/src/assets/images/sample_jeans_front_1795859983265.jpg',
        Image1: '/src/assets/images/sample_jeans_back_1795859983720.jpg',
        Comments: '',
        Vertical: 'jeans',
        brand: 'denim co',
        style_code: 'DNM-REG-014',
        ideal_for: 'Men',
        color: 'Navy Blue',
        fabric: 'Cotton Blend',
        back_type: 'NA',
        silver_purity: 'NA',
        metal_purity: 'NA',
        occasion: 'Casual',
        wash_care: 'Hand wash only, Do not bleach',
        description:
          'Classic indigo regular fit denim jeans with five-pocket styling and reinforced stitching.',
        keywords: 'regular fit jeans, navy denim, mens casual jeans',
        'Request ID': 'REQ19AQNOI6H9JNS02',
        FSN: 'JEAG8K92XYZ1209',
        'Seller ID': '44819a7c2d019b12',
        'Feed ID': 'REQ19AQNOI6H9JNS01',
        product_id: 'JEAG8K92XYZ1209',
      }
    ),
    buildProduct(
      'JEAG8K92XYZ1299',
      {
        taskId: 'TASK-DED-03',
        requestId: 'REQ19AQNOI6H9DED03',
        fsn: 'JEAG8K92XYZ1299',
        sellerId: '88210f1a4c992d01',
        feedId: 'REQ19AQNOI6H9DED03',
        namespace: 'flipkart_apparel',
        type: 'EDIT_QC',
        vertical: 'jeans',
        tags: 'flipkart_apparel, jeans, Brand_Approval, P1',
      },
      {
        Image0: '/src/assets/images/sample_jeans_front_1795859983265.jpg',
        Image1: '/src/assets/images/sample_jeans_back_1795859983720.jpg',
        Comments: '',
        Vertical: 'jeans',
        brand: 'DENIM CO.',
        style_code: 'DNM-STR-099',
        ideal_for: 'Men',
        color: 'Dark Blue',
        fabric: 'Pure Cotton',
        back_type: 'NA',
        silver_purity: 'NA',
        metal_purity: 'NA',
        occasion: 'Casual',
        wash_care: 'Cold machine wash',
        description: 'Dark indigo slim straight denim jeans with copper rivets.',
        keywords: 'straight denim, dark blue jeans, cotton jeans',
        'Request ID': 'REQ19AQNOI6H9DED03',
        FSN: 'JEAG8K92XYZ1299',
        'Seller ID': '88210f1a4c992d01',
        'Feed ID': 'REQ19AQNOI6H9DED03',
        product_id: 'JEAG8K92XYZ1299',
      }
    ),
  ];
}

export const UNIVERSAL_BASELINE_RULES: GuidelineRule[] = [
  {
    id: -1,
    vertical: '*',
    verticalKey: '*',
    step: 'All',
    guideline_title: 'Incorrect vertical',
    guideline_description: 'This product appears to be listed in the wrong vertical.',
  },
  {
    id: -2,
    vertical: '*',
    verticalKey: '*',
    step: 'All',
    guideline_title: 'Universal guideline',
    guideline_description:
      'Update the specified attribute to ensure the information accurately matches the product shown in the image.',
  },
];

export const SAMPLE_GUIDELINES: GuidelineRule[] = [
  {
    id: 1,
    vertical: 'earring',
    verticalKey: normalizeVerticalKey('earring'),
    step: 'Step1',
    guideline_title: 'Jewellery Pair Visibility in Image0',
    guideline_description:
      'Image0 for earrings must display the complete pair clearly on a clean background with no mannequins obscuring the hook/closure.',
  },
  {
    id: 2,
    vertical: 'earring',
    verticalKey: normalizeVerticalKey('earring'),
    step: 'Step1',
    guideline_title: 'Ideal For & Back Type Standardization',
    guideline_description:
      'Avoid comma-separated demographics like "Women, Girls" — normalize to "Women". Verify back_type (e.g., Fish Hook, Push Back, Lever Back) matches the visible closure in the image instead of placeholder text like "NEW".',
  },
  {
    id: 3,
    vertical: 'earring',
    verticalKey: normalizeVerticalKey('earring'),
    step: 'Step2',
    guideline_title: 'Base Material vs Plating & Purity Accuracy',
    guideline_description:
      'Ensure metal_purity / silver_purity and material_fabric accurately reflect fashion jewellery vs precious metal. Use "Alloy, Gold-plated" and standardized purity values.',
  },
  {
    id: 4,
    vertical: 'earring',
    verticalKey: normalizeVerticalKey('earring'),
    step: 'Edit_QC',
    guideline_title: 'Jewellery Stone & Pearl Consistency',
    guideline_description:
      'Cross-check description stone/pearl details against the close-up macro photo before approving final listing edit.',
  },
  {
    id: 5,
    vertical: 'jeans',
    verticalKey: normalizeVerticalKey('jeans'),
    step: 'Step1',
    guideline_title: 'Primary Color Must Match Product Image',
    guideline_description:
      'Verify the "color" attribute strictly matches the dominant garment shade visible in the product image. Dark indigo denim must not be tagged as "Light Blue".',
  },
  {
    id: 6,
    vertical: 'jeans',
    verticalKey: normalizeVerticalKey('jeans'),
    step: 'Step1',
    guideline_title: 'Brand Casing & Ideal For Standardization',
    guideline_description:
      'Normalize "brand" to official Title Case (e.g., "Denim Co.") and "ideal_for" to a single primary demographic ("Men", "Women", "Boys", or "Girls").',
  },
  {
    id: 7,
    vertical: 'jeans',
    verticalKey: normalizeVerticalKey('jeans'),
    step: 'Step2',
    guideline_title: 'Fabric Composition & Description Quality',
    guideline_description:
      'Replace informal phrases like "denim cotton mix" with "Cotton Blend" and remove unverified claims ("Best", "100% guarantee") from description.',
  },
  {
    id: 8,
    vertical: 'jeans',
    verticalKey: normalizeVerticalKey('jeans'),
    step: 'Edit_QC',
    guideline_title: 'Post-Edit Delta Verification (Edit_QC)',
    guideline_description:
      'Confirm that any seller-requested attribute update does not conflict with the existing FSN image, brand identity, or mandatory color/fabric fields.',
  },
];
