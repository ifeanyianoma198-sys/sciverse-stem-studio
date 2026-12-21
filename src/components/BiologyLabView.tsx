import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createMicroscopeStageTextures } from '../utils/threeRealismMaterials';
import {
  Microscope,
  CheckCircle2,
  HelpCircle,
  Box,
  Layers,
  Play,
  Pause,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Video,
  ZoomIn,
  ZoomOut,
  X,
  ExternalLink,
  Loader2,
  Search,
  BookOpen,
  Activity,
  MapPin,
  AlertTriangle,
  Stethoscope,
  Sparkles,
  Bookmark,
  Check,
} from 'lucide-react';
import { buildApiUrl, buildAiHeaders, parseJsonResponse } from '../lib/apiClient';
import { ChatExplanationVideo, VisualMediaAuthenticityType } from '../types';
import {
  applyBioAnatomyLayers,
  applyBio3DState,
  Bio3DRuntime,
  BioAnatomyLayer,
  buildBiology3DModel,
  updateBiology3DAnimation,
} from '../utils/biology3dBuilders';
import { BioAudioCard } from './BioAudioCard';
import { VisualBioQuizModal } from './VisualBioQuizModal';
import {
  getSavedStudyPack,
  isStudyPackSaved,
  removeStudyPackItem,
  SavedStudyPackItem,
  toggleStudyPackItem,
} from '../lib/studyCollections';

interface OrganelleSpec {
  id: string;
  name: string;
  x: number;
  y: number;
  structure: string;
  functionSummary: string;
  examNote: string;
}

type BioCategory = 'all' | 'anatomy' | 'cell_renal' | 'botany';

interface BioModelSpec {
  id: string;
  title: string;
  category: string;
  group: Exclude<BioCategory, 'all'>;
  overview: string;
  parts: OrganelleSpec[];
}

const BIOLOGY_MODELS: BioModelSpec[] = [
  {
    id: 'human_anatomy_full',
    title: 'Full 3D Human Body Anatomy',
    category: 'Whole-Body Systems Atlas',
    group: 'anatomy',
    overview: 'Toggle full human body silhouette, articulated 206-bone skeleton, striated skeletal muscles, cardiovascular, respiratory, digestive, and nervous layers interactively or explode the entire human body in real time.',
    parts: [
      {
        id: 'skin_integument',
        name: 'Human Body Contour & Integument Shell',
        x: 368,
        y: 92,
        structure: 'Proportional outer human dermal silhouette sculpted with head, neck, shoulders, pectoral torso, arms, hands, hips, legs, and grounded feet.',
        functionSummary: 'Forms the protective cutaneous envelope regulating body temperature, sensation, Vitamin D synthesis, and fluid retention.',
        examNote: 'Toggle Body Shell on/off to inspect deep skeletal, muscular, and visceral organ layers inside a realistic human silhouette.',
      },
      {
        id: 'cranium_skull',
        name: 'Sculpted Cranium, Facial Skull & Jaw Teeth',
        x: 270,
        y: 38,
        structure: 'Articulated cranial vault with sutures, supraorbital brow ridges, zygomatic cheekbones, orbital sockets, nasal piriform aperture, maxilla, mandible, and 20 upper/lower teeth.',
        functionSummary: 'Encases the brain inside rigid cortical armor while anchoring chewing muscles, sensory sockets, and upper/lower dentition.',
        examNote: 'Cranial sutures are immovable fibrous joints; the mandible forms the skull’s only freely movable synovial joint.',
      },
      {
        id: 'brain_spinal',
        name: 'Brain Cortex & Spinal Nervous System',
        x: 315,
        y: 62,
        structure: 'Folded gyri/sulci cerebral hemispheres, cerebellum, brainstem, spinal cord, brachial/sciatic nerve trunks, and femoral branches.',
        functionSummary: 'Coordinates conscious thought, motor reflex arcs, breathing rhythm, and systemic sensory integration.',
        examNote: 'Spinal cord white matter lies outside grey matter (reverse of cerebral cortex); protects rapid dorsal/ventral reflex loops.',
      },
      {
        id: 'ribcage_spine',
        name: 'Vertebral Column, Sternum & 12-Pair Ribcage',
        x: 196,
        y: 122,
        structure: '24 S-curved vertebrae with intervertebral discs and spinous/transverse processes, beveled sternum, 12 pairs of true/false/floating ribs, hyaline costal cartilage, and pelvic girdle.',
        functionSummary: 'Supports upright posture, shields heart/lungs, produces blood cells in red marrow, and expands thorax during breathing.',
        examNote: 'True ribs (pairs 1–7) attach directly to sternum via hyaline costal cartilage; intercostal muscles lift ribs during inhalation.',
      },
      {
        id: 'limb_skeleton',
        name: 'Appendicular Skeleton (Arms, Hands, Legs & Feet)',
        x: 318,
        y: 248,
        structure: 'S-shaped clavicles, winged scapulae, humeri, paired radius/ulna forearms, 5-digit articulated hands, angled femora with neck & trochanters, patellae, paired tibia/fibula shins, and grounded foot arches.',
        functionSummary: 'Provides high-leverage bipedal locomotion, balance, fine manual dexterity, and synovial weight-bearing articulation.',
        examNote: 'Ball-and-socket joints at shoulder & hip allow 360° circumduction; hinge joints at elbow & knee restrict motion to flexion/extension.',
      },
      {
        id: 'muscular_shell',
        name: 'Striated Skeletal Musculature & Tendons',
        x: 152,
        y: 205,
        structure: 'Voluntary striated muscle bellies (pectoralis major, deltoids, biceps, rectus abdominis, obliques, quadriceps, calves) contoured over the skeleton.',
        functionSummary: 'Generates body heat and high-force joint locomotion via ATP-driven actin-myosin sliding filaments.',
        examNote: 'Use the Real Skeleton preset or toggle Muscles off to inspect the articulated bones and organs cleanly underneath!',
      },
      {
        id: 'heart_vessels',
        name: 'Four-Chambered Heart & Vascular Trunks',
        x: 288,
        y: 112,
        structure: 'Beating central myocardium linked to aortic arch, carotid arteries, femoral trunks, and superior/inferior vena cava.',
        functionSummary: 'Maintains continuous double circulation — pulmonary (deoxygenated to lungs) and systemic (oxygenated to organs).',
        examNote: 'Arteries carry blood AWAY from heart under high elastic pressure; veins carry blood TOWARD heart with semilunar valves.',
      },
      {
        id: 'lungs_trachea',
        name: 'Trachea, Lungs & Muscular Diaphragm',
        x: 228,
        y: 92,
        structure: 'Cartilage-ringed windpipe bifurcating into spongy right/left pleural lungs above the dome-shaped diaphragm.',
        functionSummary: 'Drives negative-pressure ventilation to exchange O₂ and CO₂ across 70 m² of moist alveolar membranes.',
        examNote: 'Right lung is slightly wider (3 lobes) while left lung accommodates the cardiac notch (2 lobes).',
      },
      {
        id: 'digestive_renal',
        name: 'Liver, Stomach, Intestines & Kidneys',
        x: 270,
        y: 176,
        structure: 'Right-sided bi-lobed liver, left-tilted gastric sac, coiled ileum, haustrated colon, and twin retroperitoneal kidneys.',
        functionSummary: 'Digests and absorbs macronutrients via intestinal villi while kidneys filter urea and balance blood osmolality.',
        examNote: 'Hepatic portal vein delivers absorbed glucose and amino acids from ileum villi straight to the liver first.',
      },
    ],
  },
  {
    id: 'skeletal_bone',
    title: 'Long Bone & Skeletal Cross-Section',
    category: 'Skeletal Anatomy',
    group: 'anatomy',
    overview: 'Inspect the macroscopic and histological layers of a mammalian femur — from articular cartilage to compact bone and yellow marrow.',
    parts: [
      {
        id: 'cartilage',
        name: 'Articular Hyaline Cartilage',
        x: 225,
        y: 52,
        structure: 'Smooth, glassy blue-white avascular layer capping the epiphyses inside synovial joints.',
        functionSummary: 'Reduces joint friction to near zero and absorbs compressive mechanical shock during locomotion.',
        examNote: 'Degrades in osteoarthritis; nourished exclusively by synovial fluid diffusion rather than direct capillaries.',
      },
      {
        id: 'spongy_bone',
        name: 'Spongy (Cancellous) Bone & Red Marrow',
        x: 265,
        y: 95,
        structure: 'Honeycomb network of bony trabeculae aligned along lines of mechanical stress inside the epiphysis.',
        functionSummary: 'Lightens bone weight while withstanding multidirectional forces; houses hematopoietic red marrow.',
        examNote: 'Red bone marrow produces erythrocytes (RBCs), leukocytes (WBCs), and platelets.',
      },
      {
        id: 'epiphyseal_plate',
        name: 'Epiphyseal (Growth) Plate',
        x: 270,
        y: 132,
        structure: 'Band of actively dividing hyaline cartilage separating epiphysis and diaphysis in growing skeletons.',
        functionSummary: 'Drives longitudinal bone lengthening under growth hormone (GH) until ossification in adulthood.',
        examNote: 'Fuses into an epiphyseal line once adult height is attained (~18–21 years).',
      },
      {
        id: 'compact_bone',
        name: 'Compact (Cortical) Bone & Haversian Systems',
        x: 195,
        y: 195,
        structure: 'Dense outer shaft cylinder packed tightly with concentric lamellae around central Haversian canals.',
        functionSummary: 'Provides maximum bending rigidity and longitudinal weight-bearing support for the diaphysis.',
        examNote: 'Contains osteocytes inside lacunae linked via canaliculi; calcium phosphate hydroxyapatite gives hardness.',
      },
      {
        id: 'bone_marrow',
        name: 'Medullary Cavity & Yellow Marrow',
        x: 270,
        y: 205,
        structure: 'Hollow central shaft tunnel filled with adipose-rich yellow marrow and a nutrient artery.',
        functionSummary: 'Stores triglyceride energy reserves and houses major blood supply feeding inner osteocytes.',
        examNote: 'Yellow marrow can revert back to red blood-forming marrow during severe chronic anemia.',
      },
      {
        id: 'periosteum',
        name: 'Periosteum Membrane',
        x: 332,
        y: 235,
        structure: 'Tough, vascularized outer fibrous sheath anchoring tendons and ligaments via Sharpey’s fibres.',
        functionSummary: 'Supplies blood and osteoblasts for appositional bone thickening and fracture callus repair.',
        examNote: 'Richly innervated with pain receptors — bone fracture pain originates primarily here.',
      },
    ],
  },
  {
    id: 'muscular_anatomy',
    title: 'Muscle Anatomy & Sarcomere',
    category: 'Muscular Physiology',
    group: 'anatomy',
    overview: 'Observe antagonistic biceps/triceps leverage across the elbow hinge alongside sliding actin-myosin filaments inside a sarcomere.',
    parts: [
      {
        id: 'biceps',
        name: 'Biceps Brachii (Flexor)',
        x: 165,
        y: 118,
        structure: 'Spindle-shaped anterior upper-arm skeletal muscle attached across shoulder and radius.',
        functionSummary: 'Contracts and thickens (shortens) to flex the forearm upward toward the humerus.',
        examNote: 'Works as an antagonistic pair with the triceps — muscles can only pull, never push.',
      },
      {
        id: 'triceps',
        name: 'Triceps Brachii (Extensor)',
        x: 92,
        y: 125,
        structure: 'Three-headed posterior muscle running down the back of the humerus to the ulna olecranon.',
        functionSummary: 'Contracts to straighten/extend the forearm while biceps relaxes.',
        examNote: 'Exam classic: during arm lifting/flexion, Biceps contracts while Triceps relaxes.',
      },
      {
        id: 'tendon',
        name: 'Inelastic Tendons & Elbow Hinge',
        x: 170,
        y: 225,
        structure: 'Dense collagen cords transmitting contractile tension to radius/ulna bones across a class-3 lever.',
        functionSummary: 'Anchors skeletal muscles firmly to bone without stretching, maximizing speed of movement.',
        examNote: 'Tendons join muscle-to-bone (inelastic collagen); Ligaments join bone-to-bone (elastic stability).',
      },
      {
        id: 'fascicle',
        name: 'Muscle Fascicle & Multinucleate Fibres',
        x: 385,
        y: 235,
        structure: 'Bundle of elongated striated muscle fibres wrapped inside connective perimysium sheaths.',
        functionSummary: 'Synchronizes calcium release from sarcoplasmic reticulum to coordinate whole-muscle tension.',
        examNote: 'Striated appearance comes from alternating dark A-bands and light I-bands.',
      },
      {
        id: 'sarcomere',
        name: 'Sarcomere Unit (Z-Disc to Z-Disc)',
        x: 390,
        y: 95,
        structure: 'Repeating microscopic contractile unit bounded by Z-discs containing overlapping protein bands.',
        functionSummary: 'Shortens during contraction as Z-discs are pulled closer together while filament lengths remain constant.',
        examNote: 'Functional contractile unit of skeletal & cardiac muscle; I-band and H-zone narrow during contraction, A-band stays constant!',
      },
      {
        id: 'actin_myosin',
        name: 'Actin & Myosin Cross-Bridges',
        x: 390,
        y: 145,
        structure: 'Thin Actin filaments anchored at Z-discs interleaved with thick ATPase Myosin heads.',
        functionSummary: 'ATP hydrolysis cocks myosin heads to bind actin and perform the power stroke (Sliding Filament Theory).',
        examNote: 'Calcium ions (Ca²⁺) bind troponin to expose myosin-binding sites on actin; ATP is required both for power stroke and detachment (explaining rigor mortis).',
      },
    ],
  },
  {
    id: 'respiratory_system',
    title: 'Human Respiratory & Alveoli',
    category: 'Respiratory Anatomy',
    group: 'anatomy',
    overview: 'Inspect ventilation mechanics (diaphragm & lung inflation), C-shaped tracheal cartilage rings, bronchial tree, and alveolar gas exchange.',
    parts: [
      {
        id: 'trachea',
        name: 'Trachea (C-Shaped Cartilage Rings)',
        x: 215,
        y: 68,
        structure: 'Wide vertical airway reinforced by incomplete C-shaped hyaline cartilage rings and ciliated mucus epithelium.',
        functionSummary: 'Keeps the airway permanently open against negative inspiratory pressure while sweeping trapped dust upward.',
        examNote: 'Rings are C-shaped (incomplete posteriorly) so the oesophagus behind it can bulge forward when swallowing food.',
      },
      {
        id: 'bronchi',
        name: 'Primary Bronchi & Bronchioles',
        x: 215,
        y: 132,
        structure: 'Bifurcating airways branching recursively like an inverted tree into right and left lung lobes.',
        functionSummary: 'Distributes warmed, humidified, and filtered air evenly to respiratory bronchioles.',
        examNote: 'Smooth muscle in bronchioles constricts during asthma attacks, increasing airway resistance.',
      },
      {
        id: 'lungs_pleura',
        name: 'Spongy Lungs & Pleural Membranes',
        x: 135,
        y: 165,
        structure: 'Elastic paired thoracic organs enclosed by double pleural membranes containing lubricating pleural fluid.',
        functionSummary: 'Expand passively when thoracic volume increases and pressure drops below atmospheric pressure.',
        examNote: 'Right lung has 3 lobes; Left lung has 2 lobes and a cardiac notch accommodating the heart.',
      },
      {
        id: 'diaphragm',
        name: 'Muscular Diaphragm',
        x: 215,
        y: 252,
        structure: 'Dome-shaped skeletal muscle sheet separating thoracic cavity (lungs/heart) from abdominal viscera.',
        functionSummary: 'Contracts and flattens downward during inhalation (increasing thoracic volume); relaxes upward into a dome on exhalation.',
        examNote: 'Inhalation: External intercostals contract (ribs up & out) + Diaphragm contracts (flattens) -> pressure drops -> air rushes in.',
      },
      {
        id: 'alveoli',
        name: 'Alveoli & Pulmonary Capillary Bed',
        x: 418,
        y: 172,
        structure: 'Microscopic grape-like air sacs (1 cell thick squamous epithelium) wrapped by moist capillaries and surfactant.',
        functionSummary: 'Maximizes surface area (~70 m²) for rapid diffusion of O₂ into blood and CO₂ out to expired air.',
        examNote: '4 key adaptations of alveoli: (1) huge surface area, (2) one-cell-thick moist wall, (3) dense blood supply, (4) steep concentration gradient.',
      },
    ],
  },
  {
    id: 'nervous_neuron',
    title: 'Brain & Myelinated Motor Neuron',
    category: 'Nervous System',
    group: 'anatomy',
    overview: 'Follow electrical impulse transmission from dendrites across a myelinated axon via saltatory conduction to synaptic terminals.',
    parts: [
      {
        id: 'brain_cns',
        name: 'Cerebrum, Cerebellum & Medulla',
        x: 105,
        y: 78,
        structure: 'Central control centres enclosed by cranial meninges and cerebrospinal fluid.',
        functionSummary: 'Cerebrum handles conscious memory/reasoning; Cerebellum coordinates balance/posture; Medulla controls breathing & heart rate.',
        examNote: 'Classic distinction: Cerebellum = muscular coordination & balance; Medulla oblongata = involuntary autonomic reflexes.',
      },
      {
        id: 'dendrites',
        name: 'Branched Dendrites',
        x: 92,
        y: 192,
        structure: 'Short, highly branched protoplasmic extensions radiating from the cell body.',
        functionSummary: 'Receive chemical neurotransmitter signals from adjacent neurons or receptors and conduct impulses toward the soma.',
        examNote: 'Always carry nerve impulses TOWARD the cell body (soma).',
      },
      {
        id: 'soma',
        name: 'Cell Body (Soma) & Nissl Granules',
        x: 162,
        y: 192,
        structure: 'Metabolic hub housing a prominent nucleus, mitochondria, and protein-synthesizing Nissl bodies.',
        functionSummary: 'Integrates excitatory/inhibitory synaptic inputs to initiate action potentials at the axon hillock.',
        examNote: 'Clustered cell bodies inside the CNS form grey matter; outside the CNS they form ganglia.',
      },
      {
        id: 'axon_myelin',
        name: 'Myelinated Axon & Nodes of Ranvier',
        x: 315,
        y: 192,
        structure: 'Long conducting fibre insulated by lipid-rich Schwann myelin sheaths punctuated by bare Nodes of Ranvier.',
        functionSummary: 'Transmits action potentials rapidly away from soma via jumping saltatory conduction from node to node.',
        examNote: 'Myelinated axons conduct impulses up to 100× faster (~120 m/s) than unmyelinated fibres.',
      },
      {
        id: 'synapse',
        name: 'Axon Terminals & Synaptic Cleft',
        x: 448,
        y: 192,
        structure: 'Terminal boutons packed with acetylcholine synaptic vesicles adjacent to an effector muscle or dendrite.',
        functionSummary: 'Releases neurotransmitters across the synaptic cleft upon Ca²⁺ influx, triggering unidirectional signal transfer.',
        examNote: 'Synapses guarantee one-way impulse transmission because vesicles exist ONLY on the presynaptic side.',
      },
    ],
  },
  {
    id: 'digestive_system',
    title: 'Human Digestive Tract',
    category: 'Digestive Anatomy',
    group: 'anatomy',
    overview: 'Trace mechanical & enzymatic digestion, bile emulsification, villus absorption, and water reclamation through the alimentary canal.',
    parts: [
      {
        id: 'oesophagus',
        name: 'Oesophagus (Peristalsis)',
        x: 265,
        y: 55,
        structure: 'Muscular food tube lined with circular and longitudinal smooth muscle layers.',
        functionSummary: 'Propels chewed bolus into the stomach through rhythmic waves of muscular contraction (peristalsis).',
        examNote: 'Salivary amylase (ptyalin) continues digesting starch inside the bolus until stomach acid stops it.',
      },
      {
        id: 'stomach',
        name: 'Stomach (Gastric Chyme Chamber)',
        x: 325,
        y: 112,
        structure: 'J-shaped muscular sac lined with rugae folds and gastric glands secreting HCl, pepsinogen, and mucus.',
        functionSummary: 'Acidifies chyme (pH ~1.5–2) to kill bacteria and activates pepsin to hydrolyze proteins into peptides.',
        examNote: 'Protective alkaline mucus prevents pepsin & HCl from digesting the stomach wall (ulcers happen if breached).',
      },
      {
        id: 'liver_gallbladder',
        name: 'Liver & Gallbladder (Bile)',
        x: 192,
        y: 118,
        structure: 'Largest visceral metabolic gland paired with a green sac storing alkaline bile salts.',
        functionSummary: 'Bile neutralizes acidic chyme and physically emulsifies large fat globules into tiny droplets for lipase.',
        examNote: 'Trick question alert: Bile contains NO digestive enzymes — it only emulsifies lipids physically!',
      },
      {
        id: 'pancreas',
        name: 'Pancreas (Enzymes & Insulin)',
        x: 265,
        y: 162,
        structure: 'Dual exocrine-endocrine leaf-shaped organ draining pancreatic juice into the duodenum.',
        functionSummary: 'Secretes pancreatic amylase, trypsin, and lipase; Islets of Langerhans secrete insulin & glucagon.',
        examNote: 'Alkaline HCO₃⁻ creates optimum pH ~8 for small-intestinal enzymes.',
      },
      {
        id: 'small_intestine',
        name: 'Small Intestine (Ileum & Villi)',
        x: 265,
        y: 218,
        structure: 'Highly coiled ~6 m lumen folded into finger-like villi and microscopic brush-border microvilli.',
        functionSummary: 'Completes chemical digestion and absorbs glucose/amino acids (capillaries) and fatty acids (lacteals).',
        examNote: 'Villi adaptations: 1-cell thin epithelium, vast surface area, dense capillary network, and central lacteal.',
      },
      {
        id: 'large_intestine',
        name: 'Colon (Large Intestine) & Rectum',
        x: 162,
        y: 235,
        structure: 'Wide frame of ascending, transverse, and descending colon hosting vitamin-producing gut flora.',
        functionSummary: 'Reabsorbs remaining water and mineral electrolytes while compacting undigested fibre into faeces.',
        examNote: 'Symbiotic colon bacteria synthesize Vitamin K and B-complex vitamins; rapid transit causes diarrhoea.',
      },
    ],
  },
  {
    id: 'flower_reproduction',
    title: 'Insect-Pollinated Flower',
    category: 'Plant Reproduction',
    group: 'botany',
    overview: 'Inspect floral whorls adapted for entomophilous cross-pollination, pollen tube growth, and double fertilization inside the ovule.',
    parts: [
      {
        id: 'stigma_style',
        name: 'Stigma & Style (Gynoecium)',
        x: 270,
        y: 78,
        structure: 'Sticky lobed receptive tip atop a slender tubular style leading into the ovary.',
        functionSummary: 'Captures compatible pollen grains and provides sucrose nutrients for pollen tube germination down toward ovules.',
        examNote: 'Insect-pollinated stigmas are compact & sticky inside the flower; wind-pollinated ones are feathery & hanging out.',
      },
      {
        id: 'anther_filament',
        name: 'Anther & Filament (Stamen)',
        x: 175,
        y: 112,
        structure: 'Male reproductive whorl comprising a supporting filament bearing pollen sacs (anthers).',
        functionSummary: 'Produces haploid male microspores (pollen grains) containing generative and tube nuclei.',
        examNote: 'Together Anther + Filament form the Stamen (Androecium).',
      },
      {
        id: 'petals',
        name: 'Brightly Coloured Petals (Corolla)',
        x: 385,
        y: 135,
        structure: 'Large fragrant modified leaves bearing nectar guides and basal nectaries.',
        functionSummary: 'Visually attract pollinating insects (bees, butterflies) and offer landing platforms.',
        examNote: 'Absent or greatly reduced in wind-pollinated flowers (e.g. maize, grasses).',
      },
      {
        id: 'ovary_ovules',
        name: 'Ovary & Ovules',
        x: 270,
        y: 205,
        structure: 'Swollen basal chamber of the carpel housing ovules containing embryo sacs and egg nuclei.',
        functionSummary: 'Site of double fertilization; after fertilization, Ovule matures into the SEED and Ovary into the FRUIT.',
        examNote: 'High-frequency WAEC/JAMB fact: Ovule -> Seed; Ovary -> Fruit; Ovary wall -> Pericarp.',
      },
      {
        id: 'sepal_receptacle',
        name: 'Sepals (Calyx) & Receptacle',
        x: 270,
        y: 265,
        structure: 'Protective green leaf-like whorl enclosing the unopened flower bud atop the swollen stem base.',
        functionSummary: 'Shields delicate developing reproductive organs against desiccation and herbivorous insects.',
        examNote: 'All four whorls attach onto the receptacle.',
      },
    ],
  },
  {
    id: 'human_heart',
    title: 'Human Four-Chambered Heart',
    category: 'Cardiovascular Anatomy',
    group: 'anatomy',
    overview: 'Inspect systemic vs pulmonary double circulation pathways, unidirectional heart valves, and chamber wall thickness.',
    parts: [
      { id: 'ra', name: 'Right Atrium', x: 170, y: 135, structure: 'Thin-walled upper right receiving chamber housing the sinoatrial (SA) pacemaker node.', functionSummary: 'Receives deoxygenated venous blood from the body via Superior & Inferior Vena Cava.', examNote: 'Passes blood downward through the tricuspid valve into the Right Ventricle.' },
      { id: 'rv', name: 'Right Ventricle', x: 185, y: 225, structure: 'Moderate-thickness muscular lower chamber pumping along a short pulmonary circuit.', functionSummary: 'Pumps deoxygenated blood through the pulmonary artery directly to the lungs for oxygenation.', examNote: 'Thinner wall than Left Ventricle because lung capillary pressure must stay gentle.' },
      { id: 'la', name: 'Left Atrium', x: 325, y: 130, structure: 'Upper left receiving chamber connected to four pulmonary veins.', functionSummary: 'Receives freshly oxygenated blood returning from both lungs.', examNote: 'Opens via the bicuspid (mitral) valve into the Left Ventricle.' },
      { id: 'lv', name: 'Left Ventricle', x: 315, y: 235, structure: 'Thickest myocardium wall (~3× thicker than Right Ventricle).', functionSummary: 'Generates high hydrostatic pressure to pump oxygenated blood via the Aorta to the entire body.', examNote: 'Classic WAEC/JAMB question: Why is Left Ventricle thickest? To overcome high systemic resistance.' },
      { id: 'aorta', name: 'Aortic Arch & Semilunar Valve', x: 255, y: 65, structure: 'Main elastic systemic artery exiting the Left Ventricle above aortic semilunar valves.', functionSummary: 'Distributes oxygenated blood to carotid, subclavian, coronary, and systemic arteries.', examNote: 'Semilunar valves snap shut to create the second heart sound (“dub”).' },
    ],
  },
  {
    id: 'animal_cell',
    title: 'Eukaryotic Animal Cell',
    category: 'Cell Biology',
    group: 'cell_renal',
    overview: 'Click any cellular structure in 3D or 2D to inspect its ultrastructure, metabolic role, and WAEC/JAMB exam adaptations.',
    parts: [
      { id: 'nucleus', name: 'Nucleus & Nucleolus', x: 240, y: 165, structure: 'Double nuclear membrane with nuclear pores enclosing chromatin DNA and a dense nucleolus.', functionSummary: 'Stores hereditary genetic material, controls gene transcription, and assembles ribosomal subunits.', examNote: 'Controls all cellular activities; absent in mature mammalian red blood cells.' },
      { id: 'mitochondrion', name: 'Mitochondrion', x: 385, y: 125, structure: 'Double-membraned organelle with folded inner membrane (cristae) and enzyme-rich matrix.', functionSummary: 'Site of aerobic cellular respiration (Krebs cycle & oxidative phosphorylation) generating ATP.', examNote: 'Richly abundant in metabolically active cells such as sperm midpiece and cardiac muscle.' },
      { id: 'er', name: 'Rough Endoplasmic Reticulum', x: 165, y: 115, structure: 'Flattened membranous sacs studded with 80S ribosomes continuous with the outer nuclear envelope.', functionSummary: 'Synthesizes, folds, and transports secretory and membrane proteins.', examNote: 'Distinguished from Smooth ER by surface ribosomes; Smooth ER synthesizes lipids and detoxifies drugs.' },
      { id: 'golgi', name: 'Golgi Apparatus', x: 355, y: 235, structure: 'Stacked cisternae (dictyosomes) with budding transport vesicles.', functionSummary: 'Modifies, sorts, packages, and dispatches proteins and lipids (e.g. forming lysosomes and digestive enzymes).', examNote: 'Crucial in glandular secretory cells like pancreatic acinar cells.' },
      { id: 'lysosome', name: 'Lysosome', x: 145, y: 245, structure: 'Single-membrane spherical vesicle containing acidic hydrolytic enzymes.', functionSummary: 'Digests worn-out organelles (autophagy), engulfed pathogens, and damaged cells.', examNote: 'Known clinically as the “suicidal bag” of the cell during controlled autolysis.' },
      { id: 'membrane', name: 'Plasma Membrane', x: 455, y: 195, structure: 'Fluid-mosaic phospholipid bilayer embedded with integral/peripheral proteins and cholesterol.', functionSummary: 'Selectively permeable boundary regulating osmosis, active transport, and cell signalling.', examNote: 'Plant cells additionally surround this membrane with a rigid cellulose cell wall.' },
    ],
  },
  {
    id: 'plant_cell',
    title: 'Plant Parenchyma Cell',
    category: 'Cytology',
    group: 'cell_renal',
    overview: 'Explore specialized photosynthetic and turgor-maintaining organelles unique to autotrophic plant cells.',
    parts: [
      { id: 'cell_wall', name: 'Cellulose Cell Wall', x: 472, y: 150, structure: 'Rigid outer structural layer composed of cross-linked cellulose microfibrils.', functionSummary: 'Provides mechanical support, definite shape, and prevents osmotic bursting in hypotonic water.', examNote: 'Freely permeable to water and dissolved solutes; linked between adjacent cells via plasmodesmata.' },
      { id: 'chloroplast', name: 'Chloroplast', x: 150, y: 115, structure: 'Double-membrane plastid containing thylakoid stacks (grana) bearing chlorophyll inside stroma.', functionSummary: 'Converts light energy into chemical glucose via photosynthesis (light-dependent & Calvin cycle).', examNote: 'Contains its own circular DNA and 70S ribosomes (endosymbiotic origin).' },
      { id: 'vacuole', name: 'Large Central Vacuole', x: 265, y: 185, structure: 'Fluid-filled sac bounded by a selectively permeable tonoplast membrane.', functionSummary: 'Stores cell sap, sugars, and mineral ions while maintaining osmotic turgor pressure.', examNote: 'Loss of water from this vacuole pulls the cytoplasm away from the wall (plasmolysis).' },
      { id: 'p_nucleus', name: 'Peripheral Nucleus', x: 385, y: 245, structure: 'Pressed near the cell periphery by the expanding central vacuole.', functionSummary: 'Coordinates protein synthesis and mitotic cell division.', examNote: 'Always displaced toward the margin in mature plant cells.' },
      { id: 'p_mito', name: 'Plant Mitochondrion', x: 165, y: 255, structure: 'Oval cristae-folded respiratory organelle within peripheral cytoplasm.', functionSummary: 'Supplies ATP for active root ion uptake, phloem loading, and night respiration.', examNote: 'Plants perform BOTH photosynthesis (day) and cellular respiration (24/7).' },
    ],
  },
  {
    id: 'nephron',
    title: 'Kidney Nephron (Osmoregulation)',
    category: 'Excretory System',
    group: 'cell_renal',
    overview: 'Follow ultrafiltration, selective reabsorption, and ADH-regulated water balance along the functional unit of the kidney.',
    parts: [
      { id: 'bowman', name: 'Bowman’s Capsule & Glomerulus', x: 115, y: 115, structure: 'Cup-shaped epithelial capsule enclosing a high-pressure capillary knot (afferent arteriole wider than efferent).', functionSummary: 'Forces plasma water, urea, glucose, and salts across basement membrane (ultrafiltration), retaining blood cells and plasma proteins.', examNote: 'Afferent arteriole diameter > Efferent arteriole creates the high hydrostatic filtration pressure.' },
      { id: 'pct', name: 'Proximal Convoluted Tubule (PCT)', x: 215, y: 100, structure: 'Coiled tubule lined with microvilli (brush border) and abundant mitochondria.', functionSummary: 'Selectively reabsorbs 100% of glucose and amino acids plus ~65% of water and Na⁺ back into blood.', examNote: 'Presence of glucose in urine (glucosuria) points to diabetes mellitus or PCT overload.' },
      { id: 'henle', name: 'Loop of Henle', x: 270, y: 255, structure: 'U-shaped hairpin tubule descending into the hypertonic renal medulla.', functionSummary: 'Establishes a medullary osmotic gradient (counter-current multiplier) enabling urine concentration.', examNote: 'Longer in desert mammals (e.g. kangaroo rat) to maximize water conservation.' },
      { id: 'dct', name: 'Distal Convoluted Tubule & Collecting Duct', x: 390, y: 160, structure: 'Final regulatory duct passing down into the renal pelvis.', functionSummary: 'Fine-tunes water permeability under Antidiuretic Hormone (ADH) and ion secretion.', examNote: 'High blood osmolarity triggers pituitary ADH release -> aquaporin channels open -> concentrated urine.' },
    ],
  },
  {
    id: 'leaf_flower',
    title: 'Dicot Leaf Cross-Section',
    category: 'Plant Physiology',
    group: 'botany',
    overview: 'Examine tissue specializations maximizing light capture, CO₂ diffusion, and vascular transport inside a leaf.',
    parts: [
      { id: 'cuticle', name: 'Waxy Cuticle & Upper Epidermis', x: 250, y: 65, structure: 'Transparent non-cellular waxy lipid film over single-layered epidermal cells lacking chloroplasts.', functionSummary: 'Allows sunlight penetration while sharply reducing uncontrolled evaporation (transpiration).', examNote: 'Thicker in xerophytes living in arid habitats.' },
      { id: 'palisade', name: 'Palisade Mesophyll Layer', x: 205, y: 125, structure: 'Tightly packed columnar cells oriented vertically right beneath upper epidermis, packed with chloroplasts.', functionSummary: 'Primary site of photosynthesis; upright arrangement minimizes cell-wall light reflection.', examNote: 'Contains far more chloroplasts per cell than spongy mesophyll.' },
      { id: 'vascular', name: 'Vascular Bundle (Xylem & Phloem)', x: 350, y: 170, structure: 'Central leaf vein containing lignified dead Xylem vessels (top) and living Phloem sieve tubes (bottom).', functionSummary: 'Xylem transports water & mineral ions upward; Phloem translocates sucrose bi-directionally.', examNote: 'Xylem sits on upper (adaxial) side of leaf vein; Phloem on lower side.' },
      { id: 'spongy', name: 'Spongy Mesophyll & Air Spaces', x: 165, y: 195, structure: 'Loosely arranged irregular cells surrounded by interconnected intercellular air chambers.', functionSummary: 'Facilitates rapid diffusion of CO₂ and O₂ across moist mesophyll cell surfaces.', examNote: 'Air chambers open directly to substomatal cavities.' },
      { id: 'stomata', name: 'Guard Cells & Stoma', x: 255, y: 255, structure: 'Pair of kidney-shaped chloroplast-containing epidermal cells flanking a microscopic pore on lower surface.', functionSummary: 'Regulates stomatal opening/closing for CO₂ entry and transpirational water loss.', examNote: 'Unlike normal epidermal cells, guard cells DO contain chloroplasts and uneven inner wall thickening.' },
    ],
  },
];

const CATEGORY_FILTER_OPTIONS: { id: BioCategory; label: string }[] = [
  { id: 'all', label: `All Specimens (${BIOLOGY_MODELS.length})` },
  { id: 'anatomy', label: 'Human Anatomy (7)' },
  { id: 'cell_renal', label: 'Cell & Renal (3)' },
  { id: 'botany', label: 'Botany & Plant (2)' },
];

const ANATOMY_LAYER_OPTIONS: { id: BioAnatomyLayer; label: string }[] = [
  { id: 'skin', label: 'Body Shell' },
  { id: 'skeleton', label: 'Skeleton' },
  { id: 'muscles', label: 'Muscles' },
  { id: 'organs', label: 'Organs' },
  { id: 'vessels', label: 'Vessels' },
  { id: 'nervous', label: 'Nervous' },
];

const ANATOMY_PRESETS: { id: string; label: string; layers: Record<BioAnatomyLayer, boolean> }[] = [
  {
    id: 'full',
    label: 'Full Human',
    layers: { skin: true, skeleton: true, muscles: true, organs: true, vessels: true, nervous: true },
  },
  {
    id: 'skeleton_only',
    label: 'Real Skeleton',
    layers: { skin: false, skeleton: true, muscles: false, organs: false, vessels: false, nervous: false },
  },
  {
    id: 'xray_body',
    label: 'X-Ray Body',
    layers: { skin: true, skeleton: true, muscles: false, organs: true, vessels: true, nervous: false },
  },
  {
    id: 'muscles_organs',
    label: 'Muscles & Organs',
    layers: { skin: false, skeleton: true, muscles: true, organs: true, vessels: true, nervous: false },
  },
];

interface AnatomyGalleryImage {
  url: string;
  caption: string;
  sourceName: string;
  sourceUrl?: string;
  mediaType: VisualMediaAuthenticityType;
  fallbackUrls?: string[];
}

interface AnatomyCitation {
  name: string;
  url: string;
  note?: string;
}

interface AnatomyDossier {
  name: string;
  latinOrMedicalName: string;
  category: string;
  system: string;
  overview: string;
  anatomicalStructure: string;
  location: string;
  functions: string[];
  howItWorks: string[];
  bloodSupplyAndInnervation?: string;
  relatedOrgansAndSystems: Array<{ name: string; relationship: string }>;
  commonDisorders: Array<{ name: string; summary: string }>;
  relatedTopics: string[];
  matchedLabModelId?: string;
  accuracyNote: string;
  images: AnatomyGalleryImage[];
  videos: ChatExplanationVideo[];
  citations: AnatomyCitation[];
}

interface BioRealMediaRecord {
  specimenId: string;
  imageUrl?: string;
  imageCaption?: string;
  videoUrl?: string;
  videoSources?: Array<{ url: string; mime: string; width?: number; height?: number }>;
  videoCaption?: string;
  wikipediaUrl?: string;
  wikimediaVideoSearchUrl?: string;
  galleryImages?: AnatomyGalleryImage[];
  videos?: ChatExplanationVideo[];
  citations?: AnatomyCitation[];
}

const QUICK_ANATOMY_SEARCHES = [
  'Human Heart',
  'Human Brain',
  'Lungs & Alveoli',
  'Kidney & Nephron',
  'Femur Bone',
  'Liver',
  'Stomach',
  'Skeletal Muscle',
  'Skin & Epidermis',
  'Pituitary Gland',
];

const CLIENT_BIO_MEDIA_CACHE: Record<string, BioRealMediaRecord> = {};

function getMediaTypeBadgeStyle(mediaType?: string): string {
  switch (mediaType) {
    case 'Real Photograph':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'Microscopic Image':
      return 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30';
    case 'Anatomical Diagram':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
    case '3D Render / Model':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    default:
      return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30';
  }
}

export const BiologyLabView: React.FC = () => {
  const [categoryFilter, setCategoryFilter] = useState<BioCategory>('all');
  const [modelId, setModelId] = useState<string>(BIOLOGY_MODELS[0].id);
  const [viewMode, setViewMode] = useState<'3d' | '2d' | 'real'>('3d');
  const [selectedPartId, setSelectedPartId] = useState<string>(BIOLOGY_MODELS[0].parts[0].id);
  const [quizTargetId, setQuizTargetId] = useState<string | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<string>('');

  // Universal Human Anatomy & Organ Search Explorer
  const [anatomyQuery, setAnatomyQuery] = useState<string>('');
  const [anatomyDossier, setAnatomyDossier] = useState<AnatomyDossier | null>(null);
  const [anatomyLoading, setAnatomyLoading] = useState<boolean>(false);
  const [isVisualQuizOpen, setIsVisualQuizOpen] = useState<boolean>(false);
  const [isSavedDrawerOpen, setIsSavedDrawerOpen] = useState<boolean>(false);
  const [savedAnatomyItems, setSavedAnatomyItems] = useState<SavedStudyPackItem[]>(() =>
    getSavedStudyPack().filter((i) => i.kind === 'anatomy')
  );
  const [anatomyError, setAnatomyError] = useState<string>('');
  const [anatomyMediaFilter, setAnatomyMediaFilter] = useState<'all' | 'photo' | 'diagram' | 'microscopy'>('all');
  const [selectedDossierVideoIdx, setSelectedDossierVideoIdx] = useState<number>(0);

  // Real Anatomical Photos & Real Medical/Biology Videos
  const [bioMediaMap, setBioMediaMap] = useState<Record<string, BioRealMediaRecord>>(() => ({
    ...CLIENT_BIO_MEDIA_CACHE,
  }));
  const [loadingBioMediaId, setLoadingBioMediaId] = useState<string | null>(null);
  const [brokenBioImgs, setBrokenBioImgs] = useState<Record<string, boolean>>({});
  const [brokenBioVideos, setBrokenBioVideos] = useState<Record<string, boolean>>({});
  const [selectedBioGalleryIdx, setSelectedBioGalleryIdx] = useState<number>(0);
  const [selectedBioVideoIdx, setSelectedBioVideoIdx] = useState<number>(0);
  const [lightboxItem, setLightboxItem] = useState<{
    url: string;
    title: string;
    subtitle?: string;
    sourceUrl?: string;
    mediaType?: string;
  } | null>(null);
  const [bioLightboxZoom, setBioLightboxZoom] = useState<number>(1);
  const fetchedBioMediaRef = useRef<Set<string>>(new Set());

  // 3D Viewer controls
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [explodeAmount, setExplodeAmount] = useState<number>(0);
  const [controlsOpen, setControlsOpen] = useState<boolean>(true);
  const [contextLost, setContextLost] = useState<boolean>(false);
  const [resetSeed, setResetSeed] = useState<number>(0);
  const [visibleLayers, setVisibleLayers] = useState<Record<BioAnatomyLayer, boolean>>({
    skin: true,
    skeleton: true,
    muscles: true,
    organs: true,
    vessels: true,
    nervous: true,
  });

  const visibleModels =
    categoryFilter === 'all'
      ? BIOLOGY_MODELS
      : BIOLOGY_MODELS.filter((m) => m.group === categoryFilter);

  const activeModel = BIOLOGY_MODELS.find((m) => m.id === modelId) || BIOLOGY_MODELS[0];
  const selectedPart =
    activeModel.parts.find((p) => p.id === selectedPartId) || activeModel.parts[0];

  // Refs synced cleanly inside Three.js animation + click handler
  const runtimeRef = useRef<Bio3DRuntime | null>(null);
  const specimenGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const isSoftwareGlRef = useRef<boolean>(false);
  const isLowPowerRef = useRef<boolean>(false);
  const requestRenderRef = useRef<() => void>(() => {});
  const hoveredPartLabelRef = useRef<HTMLSpanElement | null>(null);

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const explodeRef = useRef(explodeAmount);
  explodeRef.current = explodeAmount;
  const modelIdRef = useRef(modelId);
  modelIdRef.current = modelId;
  const selectedPartIdRef = useRef(selectedPartId);
  selectedPartIdRef.current = selectedPartId;
  const quizTargetRef = useRef(quizTargetId);
  quizTargetRef.current = quizTargetId;
  const activeModelRef = useRef(activeModel);
  activeModelRef.current = activeModel;
  const hoveredPartIdRef = useRef<string | null>(null);
  const visibleLayersRef = useRef(visibleLayers);
  visibleLayersRef.current = visibleLayers;

  const handleSelectCategory = (cat: BioCategory) => {
    setCategoryFilter(cat);
    if (cat !== 'all') {
      const current = BIOLOGY_MODELS.find((m) => m.id === modelId);
      if (!current || current.group !== cat) {
        const first = BIOLOGY_MODELS.find((m) => m.group === cat);
        if (first) handleSelectModel(first.id);
      }
    }
  };

  const handleSelectModel = (id: string) => {
    const next = BIOLOGY_MODELS.find((m) => m.id === id) || BIOLOGY_MODELS[0];
    setModelId(next.id);
    setSelectedPartId(next.parts[0].id);
    hoveredPartIdRef.current = null;
    if (hoveredPartLabelRef.current) {
      hoveredPartLabelRef.current.textContent = next.parts[0].name;
      hoveredPartLabelRef.current.className = 'font-semibold text-[#22C55E]';
    }
    setQuizTargetId(null);
    setQuizFeedback('');
    setExplodeAmount(0);
    setSelectedBioGalleryIdx(0);
    setSelectedBioVideoIdx(0);
  };

  const handleAnatomySearch = async (overrideQuery?: string) => {
    const q = (overrideQuery !== undefined ? overrideQuery : anatomyQuery).trim();
    if (!q) return;
    if (overrideQuery !== undefined) setAnatomyQuery(q);
    setAnatomyLoading(true);
    setAnatomyError('');
    setAnatomyMediaFilter('all');
    setSelectedDossierVideoIdx(0);
    try {
      const res = await fetch(buildApiUrl('/api/animals'), {
        method: 'POST',
        headers: buildAiHeaders(),
        body: JSON.stringify({ action: 'anatomy_search', query: q }),
      });
      const data = await parseJsonResponse<any>(res, 'Unable to load anatomical dossier.');
      if (!data?.dossier) {
        throw new Error(data?.error || 'No anatomical reference found for this search.');
      }
      setAnatomyDossier(data.dossier as AnatomyDossier);
    } catch (err: any) {
      setAnatomyError(err?.message || 'Unable to retrieve anatomy dossier. Please try again.');
    } finally {
      setAnatomyLoading(false);
    }
  };

  const openLightbox = (item: {
    url: string;
    title: string;
    subtitle?: string;
    sourceUrl?: string;
    mediaType?: string;
  }) => {
    setBioLightboxZoom(1);
    setLightboxItem(item);
  };

  const toggleLayer = (layer: BioAnatomyLayer) => {
    setVisibleLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  };

  const startIdentifyQuiz = () => {
    const pick = activeModel.parts[Math.floor(Math.random() * activeModel.parts.length)];
    setQuizTargetId(pick.id);
    setQuizFeedback(
      `Click the ${viewMode === '3d' ? '3D model region' : 'diagram pin'} matching: "${pick.name}"`
    );
  };

  const handlePartClick = (part: OrganelleSpec) => {
    setSelectedPartId(part.id);
    if (quizTargetRef.current) {
      if (part.id === quizTargetRef.current) {
        setQuizFeedback(`Correct! You identified ${part.name}.`);
        setQuizTargetId(null);
      } else {
        setQuizFeedback(`You selected ${part.name}. Keep looking for the target structure!`);
      }
    }
  };

  // Sync highlight, explode & anatomical visibility layers smoothly on-demand
  useEffect(() => {
    if (runtimeRef.current) {
      applyBio3DState(runtimeRef.current, selectedPartId, explodeAmount, hoveredPartIdRef.current);
      applyBioAnatomyLayers(runtimeRef.current, visibleLayers);
      requestRenderRef.current();
    }
    if (hoveredPartLabelRef.current && hoveredPartIdRef.current === null) {
      hoveredPartLabelRef.current.textContent = selectedPart.name;
      hoveredPartLabelRef.current.className = 'font-semibold text-[#22C55E]';
    }
  }, [selectedPartId, selectedPart.name, explodeAmount, visibleLayers, modelId, viewMode]);

  useEffect(() => {
    if (isPlaying || autoRotate) {
      requestRenderRef.current();
    }
  }, [isPlaying, autoRotate]);

  // Immediately fetch real anatomical photograph & real medical/biology video for the active specimen
  useEffect(() => {
    const key = modelId.trim().toLowerCase();
    if (!key || bioMediaMap[key] || CLIENT_BIO_MEDIA_CACHE[key] || fetchedBioMediaRef.current.has(key)) {
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    fetchedBioMediaRef.current.add(key);
    setLoadingBioMediaId(key);
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(buildApiUrl('/api/animals'), {
          method: 'POST',
          headers: buildAiHeaders(),
          body: JSON.stringify({ action: 'biology_media', specimenId: key }),
        });
        const data = await parseJsonResponse<any>(res, 'Unable to load specimen photo & video.');
        if (!cancelled && data) {
          const rec: BioRealMediaRecord = {
            specimenId: key,
            imageUrl: data.imageUrl,
            imageCaption: data.imageCaption,
            videoUrl: data.videoUrl,
            videoSources: Array.isArray(data.videoSources) ? data.videoSources : undefined,
            videoCaption: data.videoCaption,
            wikipediaUrl: data.wikipediaUrl,
            wikimediaVideoSearchUrl: data.wikimediaVideoSearchUrl,
            galleryImages: Array.isArray(data.galleryImages) ? data.galleryImages : undefined,
            videos: Array.isArray(data.videos) ? data.videos : undefined,
            citations: Array.isArray(data.citations) ? data.citations : undefined,
          };
          CLIENT_BIO_MEDIA_CACHE[key] = rec;
          setBioMediaMap((prev) => ({ ...prev, [key]: rec }));
        }
      } catch {
        // Non-fatal fallback UI handles offline/error cleanly
      } finally {
        if (!cancelled) setLoadingBioMediaId((curr) => (curr === key ? null : curr));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [modelId]);

  // Persistent WebGL Interactive 3D Stage (No teardown on specimen switch!)
  useEffect(() => {
    if (viewMode !== '3d') return;
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 420;
    const isMobileOrBudget =
      window.innerWidth <= 768 ||
      (navigator.hardwareConcurrency || 8) <= 4 ||
      ((navigator as unknown as { deviceMemory?: number }).deviceMemory || 8) <= 4;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobileOrBudget,
        powerPreference: isMobileOrBudget ? 'low-power' : 'high-performance',
      });
    } catch {
      setContextLost(true);
      return;
    }

    let isSoftwareGl = false;
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rStr = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER));
      if (/(swiftshader|llvmpipe|softpipe|mesa offscreen)/i.test(rStr)) {
        isSoftwareGl = true;
      }
    } catch {
      // ignore probe failure
    }

    const isLowPowerDevice = isSoftwareGl || isMobileOrBudget;
    isSoftwareGlRef.current = isSoftwareGl;
    isLowPowerRef.current = isLowPowerDevice;
    renderer.setPixelRatio(isLowPowerDevice ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isLowPowerDevice;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090D14');
    scene.fog = new THREE.FogExp2('#090D14', 0.032);
    rendererRef.current = renderer;
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 80);
    camera.position.set(0.35, 1.05, 6.4);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isLowPowerDevice;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.4;
    controls.maxDistance = 14.5;
    controls.target.set(0, 0.05, 0);
    controlsRef.current = controls;

    // Multi-point medical-atlas studio lighting with soft anatomical under-fill
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.25);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !isLowPowerDevice;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.0);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    const underFillLight = new THREE.DirectionalLight(0xfde68a, 0.72);
    underFillLight.position.set(-2, -5, 5);
    scene.add(underFillLight);

    const warmFill = new THREE.DirectionalLight(0xfed7aa, 0.55);
    warmFill.position.set(-5, 2, 4);
    scene.add(warmFill);

    const maxAnisotropy = Math.min(isLowPowerDevice ? 2 : 8, renderer.capabilities.getMaxAnisotropy() || 1);
    const stageTextures: THREE.Texture[] = [];
    const stageTex = createMicroscopeStageTextures(maxAnisotropy, stageTextures);

    // Grounded specimen pedestal disc + clinical rim
    const stageGeo = new THREE.CylinderGeometry(3.2, 3.4, 0.14, isLowPowerDevice ? 28 : 56);
    const stageMat = new THREE.MeshStandardMaterial({
      map: stageTex.map,
      roughness: 0.44,
      metalness: 0.45,
    });
    const stageMesh = new THREE.Mesh(stageGeo, stageMat);
    stageMesh.position.y = -2.42;
    stageMesh.receiveShadow = !isLowPowerDevice;
    scene.add(stageMesh);

    const ringGeo = new THREE.TorusGeometry(3.25, 0.028, 10, isLowPowerDevice ? 36 : 72);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      roughness: 0.25,
      metalness: 0.65,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = -2.35;
    scene.add(ringMesh);

    const specimenGroup = new THREE.Group();
    scene.add(specimenGroup);
    specimenGroupRef.current = specimenGroup;

    // Raycast hover + click-to-inspect (imperative hover updates, zero React re-renders!)
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let isPointerDown = false;
    let lastHoverCheck = 0;

    let rafId = 0;
    let disposed = false;
    let elapsed = 0;
    let lastTime = performance.now();
    let lastRenderAt = 0;
    let inViewport = true;
    let renderScheduled = false;
    let lastCamSig = 0;
    let settleFramesLeft = 0;

    const updateHoverLabelDom = (hitId: string | null) => {
      if (!hoveredPartLabelRef.current) return;
      const selPart =
        activeModelRef.current.parts.find((p) => p.id === selectedPartIdRef.current) ||
        activeModelRef.current.parts[0];
      const hitPart = hitId ? activeModelRef.current.parts.find((p) => p.id === hitId) : null;
      if (hitPart && selPart && hitPart.id !== selPart.id) {
        hoveredPartLabelRef.current.textContent = `Hovering: ${hitPart.name}`;
        hoveredPartLabelRef.current.className = 'font-semibold text-sky-400';
      } else if (selPart) {
        hoveredPartLabelRef.current.textContent = selPart.name;
        hoveredPartLabelRef.current.className = 'font-semibold text-[#22C55E]';
      }
    };

    const rawGl = isSoftwareGl ? (renderer.getContext() as WebGL2RenderingContext) : null;
    const canFenceSync =
      !!rawGl &&
      typeof rawGl.fenceSync === 'function' &&
      typeof rawGl.getSyncParameter === 'function';

    const requestRender = (dampingFrames = 14) => {
      if (disposed || !inViewport || document.hidden) return;
      settleFramesLeft = Math.max(settleFramesLeft, dampingFrames);
      if (renderScheduled) return;
      renderScheduled = true;
      rafId = requestAnimationFrame(tick);
    };
    requestRenderRef.current = () => requestRender(10);

    const scheduleNextFrame = () => {
      if (disposed || !inViewport || document.hidden) {
        renderScheduled = false;
        return;
      }
      const needsContinuous =
        isPlayingRef.current || autoRotateRef.current || settleFramesLeft > 0;
      if (!needsContinuous) {
        renderScheduled = false;
        return;
      }
      renderScheduled = true;
      if (canFenceSync && rawGl) {
        const sync = rawGl.fenceSync(rawGl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!sync) {
          rafId = requestAnimationFrame(tick);
          return;
        }
        const checkFence = () => {
          if (disposed || !inViewport || document.hidden) {
            rawGl.deleteSync(sync);
            renderScheduled = false;
            return;
          }
          const status = rawGl.getSyncParameter(sync, rawGl.SYNC_STATUS);
          if (status === rawGl.SIGNALED || status === rawGl.WAIT_FAILED) {
            rawGl.deleteSync(sync);
            rafId = requestAnimationFrame(tick);
          } else {
            rafId = requestAnimationFrame(checkFence);
          }
        };
        rafId = requestAnimationFrame(checkFence);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      renderScheduled = false;
      if (disposed || !inViewport || document.hidden) return;

      // Throttle continuous animation lightly on low-power devices (~30fps) when playing automatically
      if (
        isLowPowerDevice &&
        !isSoftwareGl &&
        settleFramesLeft === 0 &&
        (isPlayingRef.current || autoRotateRef.current) &&
        now - lastRenderAt < 30
      ) {
        scheduleNextFrame();
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      lastRenderAt = now;

      if (isPlayingRef.current) {
        elapsed += dt;
        updateBiology3DAnimation(modelIdRef.current, runtimeRef.current, elapsed, explodeRef.current);
      }

      controls.autoRotate = autoRotateRef.current;
      controls.autoRotateSpeed = 1.6;
      controls.update();

      const camSig =
        camera.position.x +
        camera.position.y * 2.1 +
        camera.position.z * 3.3 +
        controls.target.x * 5.2 +
        controls.target.y * 7.4;
      if (Math.abs(camSig - lastCamSig) > 1e-4) {
        lastCamSig = camSig;
        if (controls.enableDamping) settleFramesLeft = Math.max(settleFramesLeft, 4);
      } else if (settleFramesLeft > 0) {
        settleFramesLeft -= 1;
      }

      renderer.render(scene, camera);
      scheduleNextFrame();
    };

    const handlePointerDown = (ev: PointerEvent) => {
      isPointerDown = true;
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (ev.pointerType !== 'mouse' || isPointerDown) return;
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(specimenGroup.children, true);
      const matched = hits.find((h) => typeof h.object.userData?.bioPartId === 'string');
      const hitId = matched ? (matched.object.userData.bioPartId as string) : null;
      renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      if (hitId !== hoveredPartIdRef.current) {
        hoveredPartIdRef.current = hitId;
        updateHoverLabelDom(hitId);
        if (runtimeRef.current) {
          applyBio3DState(runtimeRef.current, selectedPartIdRef.current, explodeRef.current, hitId);
          requestRender(0);
        }
      }
    };

    const handlePointerLeave = () => {
      isPointerDown = false;
      renderer.domElement.style.cursor = 'grab';
      if (hoveredPartIdRef.current !== null) {
        hoveredPartIdRef.current = null;
        updateHoverLabelDom(null);
        if (runtimeRef.current) {
          applyBio3DState(runtimeRef.current, selectedPartIdRef.current, explodeRef.current, null);
          requestRender(0);
        }
      }
    };

    const handlePointerUp = (ev: PointerEvent) => {
      isPointerDown = false;
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist > 6) return; // ignore orbit drag
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(specimenGroup.children, true);
      const matched = hits.find((h) => typeof h.object.userData?.bioPartId === 'string');
      if (matched) {
        const hitId = matched.object.userData.bioPartId as string;
        const foundPart = activeModelRef.current.parts.find((p) => p.id === hitId);
        if (foundPart) {
          handlePartClick(foundPart);
        }
      }
    };

    const handleControlsChange = () => {
      requestRender(controls.enableDamping ? 16 : 2);
    };

    controls.addEventListener('change', handleControlsChange);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const onVisibilityChange = () => {
      if (!document.hidden && !disposed && inViewport) {
        lastTime = performance.now();
        requestRender(6);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        inViewport = visible;
        if (visible && !disposed && !document.hidden) {
          lastTime = performance.now();
          requestRender(6);
        } else if (!visible && renderScheduled) {
          cancelAnimationFrame(rafId);
          renderScheduled = false;
        }
      },
      { threshold: 0.01 }
    );
    io.observe(container);

    requestRender(6);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender(2);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      requestRenderRef.current = () => {};
      document.removeEventListener('visibilitychange', onVisibilityChange);
      controls.removeEventListener('change', handleControlsChange);
      io.disconnect();
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);

      specimenGroup.traverse((obj: any) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m: any) => m.dispose());
          else obj.material.dispose();
        }
      });
      if (runtimeRef.current) {
        runtimeRef.current.textures.forEach((t) => t.dispose());
      }
      stageTextures.forEach((t) => t.dispose());
      stageGeo.dispose();
      stageMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envRT.dispose();
      controls.dispose();
      renderer.dispose();
      specimenGroupRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      rendererRef.current = null;
      sceneRef.current = null;
      runtimeRef.current = null;
    };
  }, [viewMode, resetSeed]);

  // Swap specimen cleanly inside the existing WebGL context (instantaneous switch, zero lag!)
  useEffect(() => {
    if (viewMode !== '3d') return;
    const specimenGroup = specimenGroupRef.current;
    if (!specimenGroup) return;

    while (specimenGroup.children.length > 0) {
      const child = specimenGroup.children[0];
      specimenGroup.remove(child);
      child.traverse((obj: any) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m: any) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
    if (runtimeRef.current) {
      runtimeRef.current.textures.forEach((t) => t.dispose());
    }

    const builtRuntime = buildBiology3DModel(modelId, specimenGroup, isLowPowerRef.current);
    runtimeRef.current = builtRuntime;
    applyBio3DState(builtRuntime, selectedPartIdRef.current, explodeRef.current, hoveredPartIdRef.current);
    applyBioAnatomyLayers(builtRuntime, visibleLayersRef.current);

    if (cameraRef.current && controlsRef.current) {
      if (modelId === 'human_anatomy_full') {
        cameraRef.current.position.set(0.25, 0.15, 6.4);
        controlsRef.current.target.set(0, -0.15, 0);
      } else {
        cameraRef.current.position.set(0.4, 1.35, 6.8);
        controlsRef.current.target.set(0, 0.1, 0);
      }
      controlsRef.current.update();
    }

    if (!isLowPowerRef.current && rendererRef.current && sceneRef.current && cameraRef.current) {
      try {
        rendererRef.current.compile(sceneRef.current, cameraRef.current);
      } catch {
        // ignore shader pre-compile failure
      }
    }
    requestRenderRef.current();
  }, [modelId, viewMode, resetSeed]);

  const quizTargetName = activeModel.parts.find((p) => p.id === quizTargetId)?.name;

  return (
    <div className="space-y-6">
      <section className="studio-hero-wash rounded-2xl border border-slate-200 dark:border-[#212836] bg-white dark:bg-[#0D1118] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Interactive 3D Biology &amp; Anatomy Lab
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#A1A1AA] mt-0.5">
              Rotate, explode, and inspect 3D bones, muscles, lungs, neurons, organs, and plant cross-sections — or switch to 2D diagrams and clinical media.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-[#232A38] p-1 bg-slate-100 dark:bg-[#131722]">
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                className={`studio-press px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  viewMode === '3d'
                    ? 'bg-[#22C55E] text-white'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                <span>3D Specimen</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('2d')}
                className={`studio-press px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  viewMode === '2d'
                    ? 'bg-[#22C55E] text-white'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>2D Diagram</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('real')}
                className={`studio-press px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  viewMode === 'real'
                    ? 'bg-[#22C55E] text-white'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                <span>Real Photo &amp; Video</span>
              </button>
            </div>
            <button
              type="button"
              onClick={startIdentifyQuiz}
              className="studio-press px-3.5 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <HelpCircle className="w-4 h-4" />
              <span>3D Structure Quiz</span>
            </button>
            <button
              type="button"
              onClick={() => setIsVisualQuizOpen(true)}
              className="studio-press px-3.5 py-2 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 hover:bg-[#22C55E]/20 text-[#22C55E] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>Visual Anatomy Quiz</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSavedAnatomyItems(getSavedStudyPack().filter((i) => i.kind === 'anatomy'));
                setIsSavedDrawerOpen((v) => !v);
              }}
              className={`studio-press px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap tabular-nums ${
                isSavedDrawerOpen
                  ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                  : 'border-slate-200 dark:border-[#232A38] text-slate-700 dark:text-zinc-200 hover:border-[#22C55E]/50'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Saved ({savedAnatomyItems.length})</span>
            </button>
          </div>
        </div>

        {isSavedDrawerOpen && (
          <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
              <span>Offline Anatomy Field Pack ({savedAnatomyItems.length})</span>
              <button
                type="button"
                onClick={() => setIsSavedDrawerOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            {savedAnatomyItems.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Search any human organ or structure below and tap &ldquo;Save Offline&rdquo; to store it locally for offline review.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {savedAnatomyItems.map((saved) => (
                  <div
                    key={saved.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#18181B] px-2.5 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAnatomyDossier(saved.payload as AnatomyDossier);
                        setIsSavedDrawerOpen(false);
                      }}
                      className="font-semibold text-slate-900 dark:text-white hover:text-[#22C55E] cursor-pointer"
                    >
                      {saved.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = removeStudyPackItem(saved.id).filter((i) => i.kind === 'anatomy');
                        setSavedAnatomyItems(next);
                      }}
                      aria-label={`Remove ${saved.title}`}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Universal Human Anatomy & Physiology Search */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAnatomySearch();
          }}
          className="pt-2 border-t border-slate-200 dark:border-[#27272A] space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={anatomyQuery}
                onChange={(e) => setAnatomyQuery(e.target.value)}
                placeholder="Search any human body part, organ, bone, muscle, tissue, or system (e.g. Heart, Femur, Kidney, Vagus Nerve)..."
                aria-label="Search human anatomy or biology topic"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#22C55E]"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={anatomyLoading || !anatomyQuery.trim()}
                className="px-4 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {anatomyLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>Explore Anatomy</span>
              </button>
              <button
                type="button"
                onClick={() => handleAnatomySearch(activeModel.title)}
                disabled={anatomyLoading}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#27272A] hover:bg-slate-100 dark:hover:bg-[#18181B] text-slate-700 dark:text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title={`Open full scientific dossier for ${activeModel.title}`}
              >
                <BookOpen className="w-3.5 h-3.5 text-[#22C55E]" />
                <span>Full Dossier</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 shrink-0 mr-1">
              Quick Atlas:
            </span>
            {QUICK_ANATOMY_SEARCHES.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => handleAnatomySearch(topic)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#141418] hover:border-[#22C55E]/50 text-[11px] font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                {topic}
              </button>
            ))}
          </div>
        </form>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none border-b border-slate-200 dark:border-[#27272A]">
          {CATEGORY_FILTER_OPTIONS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectCategory(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 mb-1.5 transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/40'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#18181B]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Specimen Model Buttons */}
        <div className="flex flex-wrap gap-2">
          {visibleModels.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleSelectModel(m.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                modelId === m.id
                  ? 'bg-[#22C55E] text-white font-bold'
                  : 'bg-slate-100 dark:bg-[#18181B] text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-[#27272A]'
              }`}
            >
              {m.title}
            </button>
          ))}
        </div>

        {quizFeedback && (
          <div className="p-3 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
            <span>{quizTargetName ? `Locate & click: ${quizTargetName}` : quizFeedback}</span>
          </div>
        )}
      </section>

      {/* Universal Anatomy Search Dossier Workspace */}
      {anatomyLoading && (
        <section className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-6 flex items-center justify-center gap-3 text-xs sm:text-sm text-slate-600 dark:text-zinc-300">
          <Loader2 className="w-5 h-5 animate-spin text-[#22C55E] shrink-0" />
          <span>
            Retrieving multi-source scientific images (NIH Open-i, Wellcome Collection, OpenStax, Wikimedia), real educational anatomy videos, and clinical references...
          </span>
        </section>
      )}

      {anatomyError && !anatomyLoading && (
        <section className="rounded-2xl border border-red-300 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{anatomyError}</span>
          </div>
          <button
            type="button"
            onClick={() => handleAnatomySearch()}
            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </section>
      )}

      {anatomyDossier && !anatomyLoading && (() => {
        const validImages = anatomyDossier.images.filter((img) => !brokenBioImgs[img.url]);
        const filteredImages = validImages.filter((img) => {
          if (anatomyMediaFilter === 'all') return true;
          if (anatomyMediaFilter === 'photo') return img.mediaType === 'Real Photograph';
          if (anatomyMediaFilter === 'microscopy') return img.mediaType === 'Microscopic Image';
          return (
            img.mediaType === 'Anatomical Diagram' ||
            img.mediaType === 'Medical Illustration' ||
            img.mediaType === '3D Render / Model'
          );
        });
        const dossierVideos = anatomyDossier.videos || [];
        const activeVid = dossierVideos[selectedDossierVideoIdx] || dossierVideos[0];
        const activeVidSources = (activeVid?.videoSources || []).filter((s) => !brokenBioVideos[s.url]);
        const activeVidSingleUrl =
          activeVid?.videoUrl && !brokenBioVideos[activeVid.videoUrl] ? activeVid.videoUrl : undefined;
        const canStreamActiveVideo = activeVidSources.length > 0 || Boolean(activeVidSingleUrl);

        return (
          <section className="rounded-2xl border border-[#22C55E]/35 bg-white dark:bg-[#0A0A0A] p-4 sm:p-6 space-y-6">
            {/* Dossier Header */}
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-slate-200 dark:border-[#27272A] pb-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="px-2.5 py-0.5 rounded-md bg-[#22C55E]/15 text-[#22C55E]">
                    {anatomyDossier.category}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-[#18181B] text-slate-700 dark:text-zinc-300">
                    {anatomyDossier.system}
                  </span>
                  <span className="italic text-slate-500 dark:text-zinc-400">
                    {anatomyDossier.latinOrMedicalName}
                  </span>
                </div>
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {anatomyDossier.name}
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed max-w-4xl">
                  {anatomyDossier.overview}
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                  {anatomyDossier.accuracyNote}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {anatomyDossier.matchedLabModelId && (
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectModel(anatomyDossier.matchedLabModelId!);
                      setViewMode('3d');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Box className="w-4 h-4" />
                    <span>Open 3D Model</span>
                  </button>
                )}
                {(() => {
                  const dossierSaveId = `anatomy_${anatomyDossier.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
                  const isSavedNow = isStudyPackSaved(dossierSaveId);
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const res = toggleStudyPackItem({
                          id: dossierSaveId,
                          kind: 'anatomy',
                          title: anatomyDossier.name,
                          subtitle: anatomyDossier.latinOrMedicalName || anatomyDossier.system,
                          category: anatomyDossier.category,
                          imageUrl: anatomyDossier.images?.[0]?.url,
                          summary: anatomyDossier.overview,
                          savedAt: Date.now(),
                          payload: anatomyDossier,
                        });
                        setSavedAnatomyItems(res.items.filter((i) => i.kind === 'anatomy'));
                      }}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        isSavedNow
                          ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                          : 'border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-200 hover:border-[#22C55E]'
                      }`}
                    >
                      {isSavedNow ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                      <span>{isSavedNow ? 'Saved Offline' : 'Save Offline'}</span>
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setAnatomyDossier(null)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#27272A] hover:bg-slate-100 dark:hover:bg-[#18181B] text-xs font-semibold text-slate-600 dark:text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close Dossier</span>
                </button>
              </div>
            </div>

            <BioAudioCard
              mode="anatomy"
              commonName={anatomyDossier.name}
              specimenId={anatomyDossier.matchedLabModelId}
              title={`Clinical Sounds & Auscultation · ${anatomyDossier.name}`}
            />

            {/* Multi-Source Classified Visual Gallery & Real Educational Videos */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left 7 cols: Multi-source images with authenticity classification */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <ImageIcon className="w-4 h-4 text-[#22C55E]" />
                    <span>Multi-Source Anatomical Images ({filteredImages.length})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'photo', label: 'Real Photos' },
                        { id: 'diagram', label: 'Diagrams & Plates' },
                        { id: 'microscopy', label: 'Microscopy' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setAnatomyMediaFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                          anatomyMediaFilter === tab.id
                            ? 'bg-[#22C55E] text-white'
                            : 'bg-slate-100 dark:bg-[#18181B] text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredImages.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {filteredImages.map((img, i) => (
                      <div
                        key={`${img.url}-${i}`}
                        className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#0D1017] overflow-hidden flex flex-col justify-between"
                      >
                        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-[#27272A] flex items-center justify-between gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getMediaTypeBadgeStyle(
                              img.mediaType
                            )}`}
                          >
                            {img.mediaType}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              openLightbox({
                                url: img.url,
                                title: anatomyDossier.name,
                                subtitle: `${img.mediaType} · ${img.sourceName}`,
                                sourceUrl: img.sourceUrl || img.url,
                                mediaType: img.mediaType,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#22C55E] hover:underline cursor-pointer"
                          >
                            <ZoomIn className="w-3 h-3" />
                            <span>Inspect</span>
                          </button>
                        </div>
                        <div
                          onClick={() =>
                            openLightbox({
                              url: img.url,
                              title: anatomyDossier.name,
                              subtitle: `${img.mediaType} · ${img.sourceName}`,
                              sourceUrl: img.sourceUrl || img.url,
                              mediaType: img.mediaType,
                            })
                          }
                          className="h-44 bg-[#090D14] flex items-center justify-center overflow-hidden cursor-zoom-in"
                        >
                          <img
                            src={img.url}
                            alt={`${anatomyDossier.name} - ${img.mediaType}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="max-w-full max-h-full w-auto h-auto object-contain"
                            onError={() =>
                              setBrokenBioImgs((prev) => ({
                                ...prev,
                                [img.url]: true,
                              }))
                            }
                          />
                        </div>
                        <div className="p-2.5 border-t border-slate-200 dark:border-[#27272A] space-y-1 text-[11px]">
                          <p className="text-slate-700 dark:text-zinc-200 line-clamp-2">{img.caption}</p>
                          <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-zinc-400">
                            <span className="font-semibold truncate">{img.sourceName}</span>
                            <a
                              href={img.sourceUrl || img.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline shrink-0"
                            >
                              <span>Source</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#11141B] p-5 text-center text-xs text-slate-500 dark:text-zinc-400">
                    No images match this filter category. Switch to &quot;All&quot; to inspect all retrieved biomedical plates and photos.
                  </div>
                )}
              </div>

              {/* Right 5 cols: Real Human Anatomy Educational Videos */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <Video className="w-4 h-4 text-[#22C55E]" />
                    <span>Real Anatomy Videos &amp; 3D Clips ({dossierVideos.length})</span>
                  </div>
                </div>

                {activeVid ? (
                  <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#0D1017] overflow-hidden space-y-0">
                    <div className="px-3.5 py-2 border-b border-slate-200 dark:border-[#27272A] flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {activeVid.title}
                      </span>
                      {activeVid.videoKind && (
                        <span className="px-2 py-0.5 rounded bg-[#22C55E]/15 text-[#22C55E] text-[10px] font-bold shrink-0">
                          {activeVid.videoKind}
                        </span>
                      )}
                    </div>

                    {canStreamActiveVideo ? (
                      <div className="h-52 sm:h-60 bg-black flex items-center justify-center">
                        <video
                          key={activeVidSources[0]?.url || activeVidSingleUrl}
                          controls
                          playsInline
                          preload="metadata"
                          poster={activeVid.posterUrl}
                          onError={() => {
                            const keyUrl = activeVidSources[0]?.url || activeVidSingleUrl;
                            if (keyUrl) {
                              setBrokenBioVideos((prev) => ({ ...prev, [keyUrl]: true }));
                            }
                          }}
                          className="w-full h-full object-contain bg-black"
                        >
                          {activeVidSources.length > 0 ? (
                            activeVidSources.map((src, idx, arr) => (
                              <source
                                key={src.url}
                                src={src.url}
                                type={src.mime}
                                onError={
                                  idx === arr.length - 1
                                    ? () =>
                                        setBrokenBioVideos((prev) => ({
                                          ...prev,
                                          [activeVidSources[0].url]: true,
                                        }))
                                    : undefined
                                }
                              />
                            ))
                          ) : (
                            <source src={activeVidSingleUrl} />
                          )}
                        </video>
                      </div>
                    ) : (
                      <div className="h-44 flex flex-col items-center justify-center p-4 text-center text-xs text-slate-500 dark:text-zinc-400 gap-2">
                        <Video className="w-6 h-6 text-slate-400" />
                        <span>Direct inline playback unavailable on this format; watch on original repository:</span>
                        <a
                          href={activeVid.originalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-[#22C55E] hover:underline"
                        >
                          <span>Open Original Video Source</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}

                    <div className="p-3 border-t border-slate-200 dark:border-[#27272A] space-y-2 text-xs">
                      <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">
                        {activeVid.description}
                      </p>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-500 dark:text-zinc-400">
                          Source: {activeVid.sourceName}
                        </span>
                        <a
                          href={activeVid.originalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-sky-600 dark:text-sky-400 hover:underline"
                        >
                          <span>Original Video Link</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    {dossierVideos.length > 1 && (
                      <div className="p-2.5 border-t border-slate-200 dark:border-[#27272A] space-y-1.5 bg-white dark:bg-[#0A0A0A]">
                        <div className="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                          More Educational Clips ({dossierVideos.length}):
                        </div>
                        <div className="space-y-1">
                          {dossierVideos.map((vid, idx) => (
                            <button
                              key={`${vid.title}-${idx}`}
                              type="button"
                              onClick={() => setSelectedDossierVideoIdx(idx)}
                              className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                idx === selectedDossierVideoIdx
                                  ? 'bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/40'
                                  : 'bg-slate-50 dark:bg-[#141418] text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#1D1D24]'
                              }`}
                            >
                              <span className="truncate">{idx + 1}. {vid.title}</span>
                              <span className="text-[10px] opacity-75 shrink-0">{vid.sourceName}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#11141B] p-4 text-xs text-slate-500 dark:text-zinc-400 space-y-2">
                    <p>No direct video file matched automatically on Wikimedia Commons for this term.</p>
                    <a
                      href={`https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
                        `${anatomyDossier.name} filetype:video`
                      )}&title=Special:MediaSearch&type=video`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-[#22C55E] hover:underline"
                    >
                      <span>Search Wikimedia Commons Clinical Videos</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Comprehensive Anatomical Structure, Location, Functions & Step-by-Step Mechanism */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#22C55E]">
                  <Microscope className="w-4 h-4" />
                  <span>Anatomical Structure &amp; Histology</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                  {anatomyDossier.anatomicalStructure}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#22C55E]">
                  <MapPin className="w-4 h-4" />
                  <span>Anatomical Location &amp; Relationships</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                  {anatomyDossier.location}
                </p>
                {anatomyDossier.bloodSupplyAndInnervation && (
                  <p className="text-xs text-slate-600 dark:text-zinc-400 pt-1 border-t border-slate-200 dark:border-[#27272A]">
                    <strong className="text-slate-800 dark:text-zinc-200">Vascular &amp; Nerve Supply: </strong>
                    {anatomyDossier.bloodSupplyAndInnervation}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#22C55E]">
                  <Activity className="w-4 h-4" />
                  <span>Primary Physiological Functions</span>
                </div>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-zinc-300">
                  {anatomyDossier.functions.map((fn, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="font-mono font-bold text-[#22C55E] shrink-0">{idx + 1}.</span>
                      <span>{fn}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#22C55E]">
                  <Layers className="w-4 h-4" />
                  <span>How It Works (Step-by-Step Mechanism)</span>
                </div>
                <ol className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-zinc-300">
                  {anatomyDossier.howItWorks.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-[#22C55E]/15 text-[#22C55E] font-mono text-[10px] font-bold shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{step.replace(/^Step\s*\d+\s*:\s*/i, '')}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Related Organs, Common Clinical Disorders, Related Topics & Authoritative Citations */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                  <Stethoscope className="w-4 h-4 text-[#22C55E]" />
                  <span>Common Clinical Disorders</span>
                </div>
                <div className="space-y-2">
                  {anatomyDossier.commonDisorders.map((dis, idx) => (
                    <div key={idx} className="text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">{dis.name}: </span>
                      <span className="text-slate-600 dark:text-zinc-300">{dis.summary}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-3">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">
                    Related Organs &amp; Body Systems (Click to Explore)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {anatomyDossier.relatedOrgansAndSystems.map((rel, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleAnatomySearch(rel.name)}
                        title={rel.relationship}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#18181B] hover:border-[#22C55E] text-[11px] font-semibold text-slate-800 dark:text-zinc-200 cursor-pointer transition-colors"
                      >
                        {rel.name}
                      </button>
                    ))}
                  </div>
                </div>

                {anatomyDossier.relatedTopics.length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white mb-1.5">
                      Related Topics
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {anatomyDossier.relatedTopics.map((topic, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleAnatomySearch(topic)}
                          className="px-2.5 py-1 rounded-lg bg-[#22C55E]/10 hover:bg-[#22C55E]/20 text-[11px] font-semibold text-[#16A34A] dark:text-[#22C55E] cursor-pointer"
                        >
                          {topic}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Scientific Sources & Citations */}
            <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <BookOpen className="w-4 h-4 text-[#22C55E]" />
                <span>Verified Medical &amp; Scientific Sources (Click to Verify Original Reference)</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {anatomyDossier.citations.map((cit, idx) => (
                  <a
                    key={idx}
                    href={cit.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#18181B] hover:border-sky-500/60 text-xs font-semibold text-sky-600 dark:text-sky-400 inline-flex items-center gap-1.5"
                    title={cit.note || cit.name}
                  >
                    <span>{cit.name}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          </section>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: 3D WebGL Viewport / 2D SVG Diagram + Real Anatomical Image & Real Clinical Video */}
        <div className="lg:col-span-7 space-y-5">
          {viewMode !== 'real' && (
            <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#A1A1AA]">
                <span>
                  <strong className="text-slate-900 dark:text-white">{activeModel.category}</strong> ·{' '}
                  {activeModel.overview}
                </span>
              </div>

              {viewMode === '3d' ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-[#090D14] overflow-hidden">
              <div className="px-3.5 py-2 bg-[#0D131D] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                <span>Drag to rotate 360° · Scroll to zoom · Click any 3D structure to inspect</span>
                <span ref={hoveredPartLabelRef} className="font-semibold text-[#22C55E]">
                  {selectedPart.name}
                </span>
              </div>

              {contextLost ? (
                <div className="p-10 text-center text-xs text-slate-300 space-y-3">
                  <p>WebGL 3D context could not initialize on this browser. You can use the 2D Labelled Diagram view anytime.</p>
                  <button
                    type="button"
                    onClick={() => setViewMode('2d')}
                    className="px-4 py-2 rounded-xl bg-[#22C55E] text-white font-bold cursor-pointer"
                  >
                    Switch to 2D Labelled Diagram
                  </button>
                </div>
              ) : (
                <div ref={mountRef} className="w-full h-[390px] sm:h-[470px]" />
              )}

              {/* Compact Bottom 3D Control Dock */}
              <div className="bg-[#0D131D] border-t border-white/10 px-3.5 py-2.5 text-xs text-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsPlaying((v) => !v)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAutoRotate((v) => !v)}
                      className={`px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                        autoRotate
                          ? 'border-[#22C55E] text-[#22C55E] bg-[#22C55E]/15'
                          : 'border-white/15 text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      Auto-Spin
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExplodeAmount(0);
                        setResetSeed((s) => s + 1);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-white/15 text-slate-300 hover:bg-white/5 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset View</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setControlsOpen((v) => !v)}
                    className="text-[11px] font-semibold text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <span>Layers &amp; Explode</span>
                    {controlsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {controlsOpen && (
                  <div className="mt-2.5 pt-2 border-t border-white/10 space-y-2.5">
                    {modelId === 'human_anatomy_full' && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-400 mr-1">View Presets:</span>
                          {ANATOMY_PRESETS.map((preset) => {
                            const isActive = ANATOMY_LAYER_OPTIONS.every(
                              (opt) => visibleLayers[opt.id] === preset.layers[opt.id]
                            );
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => setVisibleLayers({ ...preset.layers })}
                                className={`px-2 py-1 rounded-md text-[11px] font-bold border cursor-pointer transition-colors ${
                                  isActive
                                    ? 'bg-[#22C55E] text-white border-[#22C55E]'
                                    : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-400 mr-1">System Layers:</span>
                          {ANATOMY_LAYER_OPTIONS.map((layer) => {
                            const active = visibleLayers[layer.id];
                            return (
                              <button
                                key={layer.id}
                                type="button"
                                onClick={() => toggleLayer(layer.id)}
                                className={`px-2 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-[#22C55E]/20 text-[#22C55E] border-[#22C55E]/50'
                                    : 'bg-transparent text-slate-500 border-white/10 hover:text-slate-300'
                                }`}
                              >
                                {layer.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-slate-400 whitespace-nowrap">Explode Layers:</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={explodeAmount}
                        onChange={(e) => setExplodeAmount(parseFloat(e.target.value))}
                        className="flex-1 accent-[#22C55E] cursor-pointer"
                      />
                      <span className="font-mono text-[11px] text-[#22C55E] tabular-nums w-10 text-right">
                        {Math.round(explodeAmount * 100)}%
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <svg viewBox="0 0 540 320" className="w-full h-auto rounded-xl border border-slate-200 dark:border-[#27272A] bg-[#0B1117]">
              <defs>
                <radialGradient id="bioStageBg" cx="50%" cy="45%" r="65%">
                  <stop offset="0%" stopColor="#131D2B" />
                  <stop offset="100%" stopColor="#090D14" />
                </radialGradient>
                <linearGradient id="boneShaftGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#D6C8AF" />
                  <stop offset="35%" stopColor="#F8F3E8" />
                  <stop offset="75%" stopColor="#EDE2CD" />
                  <stop offset="100%" stopColor="#B8A990" />
                </linearGradient>
                <radialGradient id="spongyBoneGrad" cx="45%" cy="45%" r="60%">
                  <stop offset="0%" stopColor="#E11D48" />
                  <stop offset="65%" stopColor="#9F1239" />
                  <stop offset="100%" stopColor="#640E27" />
                </radialGradient>
                <linearGradient id="marrowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#EAB308" />
                  <stop offset="50%" stopColor="#FEF08A" />
                  <stop offset="100%" stopColor="#CA8A04" />
                </linearGradient>
                <linearGradient id="muscleBellyGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#7F1D1D" />
                  <stop offset="42%" stopColor="#DC2626" />
                  <stop offset="100%" stopColor="#6B1414" />
                </linearGradient>
                <radialGradient id="lungLobeGrad" cx="40%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#FB7185" stopOpacity="0.88" />
                  <stop offset="65%" stopColor="#BE185D" stopOpacity="0.82" />
                  <stop offset="100%" stopColor="#701A3B" stopOpacity="0.85" />
                </radialGradient>
                <radialGradient id="brainCortexGrad" cx="40%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#FECDD3" />
                  <stop offset="65%" stopColor="#FB7185" />
                  <stop offset="100%" stopColor="#BE123C" />
                </radialGradient>
                <radialGradient id="liverGrad" cx="35%" cy="35%" r="70%">
                  <stop offset="0%" stopColor="#991B1B" />
                  <stop offset="75%" stopColor="#5C1313" />
                  <stop offset="100%" stopColor="#3B0B0B" />
                </radialGradient>
                <radialGradient id="stomachGrad" cx="35%" cy="35%" r="70%">
                  <stop offset="0%" stopColor="#FDA4AF" />
                  <stop offset="60%" stopColor="#E11D48" />
                  <stop offset="100%" stopColor="#9F1239" />
                </radialGradient>
                <linearGradient id="petalGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#FB7185" />
                  <stop offset="60%" stopColor="#E11D48" />
                  <stop offset="100%" stopColor="#881337" />
                </linearGradient>
                <radialGradient id="heartGrad" cx="40%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#DC2626" />
                  <stop offset="65%" stopColor="#991B1B" />
                  <stop offset="100%" stopColor="#450A0A" />
                </radialGradient>
                <radialGradient id="cytoplasmGrad" cx="50%" cy="50%" r="60%">
                  <stop offset="0%" stopColor="#1E3A5F" />
                  <stop offset="100%" stopColor="#0F1F33" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="540" height="320" fill="url(#bioStageBg)" />

              {/* 0: Full-Body Layered Human Anatomy Diagram */}
              {activeModel.id === 'human_anatomy_full' && (
                <g>
                  {/* Translucent Muscular Silhouette */}
                  <circle cx="270" cy="48" r="28" fill="url(#boneShaftGrad)" stroke="#CBD5E1" strokeWidth="2" />
                  <ellipse cx="270" cy="42" rx="19" ry="15" fill="url(#brainCortexGrad)" opacity="0.92" />
                  <line x1="270" y1="68" x2="270" y2="215" stroke="#FDE047" strokeWidth="4" strokeDasharray="4 2" />
                  {/* Shoulders & Arms */}
                  <rect x="195" y="78" width="150" height="118" rx="34" fill="url(#muscleBellyGrad)" fillOpacity="0.45" stroke="#FCA5A5" strokeOpacity="0.45" strokeWidth="2" />
                  <rect x="172" y="88" width="22" height="106" rx="10" fill="url(#boneShaftGrad)" opacity="0.88" />
                  <rect x="346" y="88" width="22" height="106" rx="10" fill="url(#boneShaftGrad)" opacity="0.88" />
                  {/* Ribcage */}
                  {[94, 108, 122, 136].map((ry) => (
                    <ellipse key={ry} cx="270" cy={ry} rx="46" ry="7" fill="none" stroke="#EDE2CD" strokeWidth="2.5" opacity="0.72" />
                  ))}
                  {/* Lungs & Heart */}
                  <ellipse cx="242" cy="110" rx="22" ry="30" fill="url(#lungLobeGrad)" />
                  <ellipse cx="298" cy="110" rx="21" ry="29" fill="url(#lungLobeGrad)" />
                  <circle cx="282" cy="112" r="14" fill="url(#heartGrad)" stroke="#F87171" strokeWidth="2" />
                  <line x1="276" y1="74" x2="276" y2="206" stroke="#EF4444" strokeWidth="4" />
                  <line x1="283" y1="74" x2="283" y2="206" stroke="#3B82F6" strokeWidth="3.5" />
                  {/* Liver, Stomach & Intestines */}
                  <polygon points="228,144 268,144 240,168" fill="url(#liverGrad)" />
                  <ellipse cx="288" cy="154" rx="18" ry="12" fill="url(#stomachGrad)" />
                  <rect x="242" y="170" width="56" height="28" rx="10" fill="#FB7185" fillOpacity="0.72" stroke="#B45309" strokeWidth="4" />
                  {/* Pelvis & Lower Limbs */}
                  <ellipse cx="270" cy="206" rx="36" ry="16" fill="url(#boneShaftGrad)" />
                  <rect x="234" y="216" width="24" height="82" rx="10" fill="url(#boneShaftGrad)" />
                  <rect x="282" y="216" width="24" height="82" rx="10" fill="url(#boneShaftGrad)" />
                  <rect x="140" y="212" width="38" height="72" rx="12" fill="url(#muscleBellyGrad)" opacity="0.88" stroke="#FCA5A5" strokeWidth="1.5" />
                </g>
              )}

              {/* 1: Skeletal Long Bone */}
              {activeModel.id === 'skeletal_bone' && (
                <g>
                  <ellipse cx="225" cy="52" rx="50" ry="23" fill="#DBEAFE" stroke="#93C5FD" strokeWidth="2.5" />
                  <ellipse cx="270" cy="95" rx="70" ry="39" fill="url(#spongyBoneGrad)" stroke="#FB7185" strokeWidth="2.5" />
                  {/* Trabecular lattice hint */}
                  <path d="M 225 88 Q 250 75 275 95 T 315 88 M 235 106 Q 268 118 308 104" fill="none" stroke="#FECDD3" strokeOpacity="0.45" strokeWidth="1.5" />
                  <rect x="202" y="128" width="136" height="9" rx="4" fill="#38BDF8" />
                  <rect x="200" y="138" width="140" height="125" rx="14" fill="url(#boneShaftGrad)" stroke="#CBD5E1" strokeWidth="3" />
                  <rect x="234" y="142" width="72" height="115" rx="10" fill="url(#marrowGrad)" opacity="0.94" />
                  <line x1="270" y1="145" x2="270" y2="255" stroke="#DC2626" strokeWidth="3.5" />
                  <line x1="276" y1="148" x2="276" y2="252" stroke="#2563EB" strokeWidth="2.5" />
                  <rect x="336" y="170" width="10" height="86" rx="4" fill="#FB923C" />
                  <ellipse cx="270" cy="278" rx="64" ry="26" fill="url(#boneShaftGrad)" stroke="#94A3B8" strokeWidth="2.5" />
                  <ellipse cx="242" cy="296" rx="22" ry="9" fill="#DBEAFE" opacity="0.85" />
                  <ellipse cx="298" cy="296" rx="22" ry="9" fill="#DBEAFE" opacity="0.85" />
                </g>
              )}

              {/* 2: Muscle Anatomy & Sarcomere */}
              {activeModel.id === 'muscular_anatomy' && (
                <g>
                  <rect x="115" y="42" width="32" height="175" rx="12" fill="url(#boneShaftGrad)" />
                  <path d="M 115 215 L 250 235 L 250 255 L 115 235 Z" fill="url(#boneShaftGrad)" />
                  <ellipse cx="165" cy="120" rx="34" ry="64" fill="url(#muscleBellyGrad)" stroke="#FCA5A5" strokeWidth="2" />
                  <path d="M 152 68 Q 145 120 152 172 M 165 60 Q 165 120 165 180 M 178 68 Q 185 120 178 172" fill="none" stroke="#FECACA" strokeOpacity="0.4" strokeWidth="1.5" />
                  <ellipse cx="92" cy="128" rx="23" ry="56" fill="#7F1D1D" stroke="#F87171" strokeWidth="2" />
                  {/* Sarcomere inset */}
                  <rect x="295" y="45" width="195" height="130" rx="12" fill="#0F172A" stroke="#334155" strokeWidth="2" />
                  <line x1="315" y1="62" x2="315" y2="160" stroke="#38BDF8" strokeWidth="5" />
                  <line x1="465" y1="62" x2="465" y2="160" stroke="#38BDF8" strokeWidth="5" />
                  {[82, 110, 138].map((sy) => (
                    <g key={sy}>
                      <line x1="315" y1={sy} x2="375" y2={sy} stroke="#FEF08A" strokeWidth="3" />
                      <line x1="405" y1={sy} x2="465" y2={sy} stroke="#FEF08A" strokeWidth="3" />
                      <line x1="350" y1={sy + 12} x2="430" y2={sy + 12} stroke="#F43F5E" strokeWidth="6" strokeLinecap="round" />
                    </g>
                  ))}
                  <circle cx="385" cy="235" r="37" fill="url(#muscleBellyGrad)" stroke="#FCA5A5" strokeWidth="3" />
                  <circle cx="375" cy="226" r="10" fill="#EF4444" stroke="#FECACA" strokeWidth="1" />
                  <circle cx="398" cy="240" r="11" fill="#EF4444" stroke="#FECACA" strokeWidth="1" />
                </g>
              )}

              {/* 3: Human Respiratory & Alveoli */}
              {activeModel.id === 'respiratory_system' && (
                <g>
                  <rect x="200" y="34" width="30" height="82" rx="6" fill="#FDA4AF" stroke="#E2E8F0" strokeWidth="2.5" />
                  {[46, 62, 78, 94].map((ry) => (
                    <line key={ry} x1="199" y1={ry} x2="231" y2={ry} stroke="#F1F5F9" strokeWidth="3.5" />
                  ))}
                  <path d="M 215 114 L 155 155 M 215 114 L 275 155" stroke="#FB7185" strokeWidth="14" strokeLinecap="round" />
                  <ellipse cx="135" cy="175" rx="64" ry="74" fill="url(#lungLobeGrad)" stroke="#F472B6" strokeWidth="2.5" />
                  <line x1="76" y1="158" x2="190" y2="165" stroke="#FDA4AF" strokeOpacity="0.45" strokeWidth="1.5" />
                  <line x1="79" y1="200" x2="188" y2="195" stroke="#FDA4AF" strokeOpacity="0.45" strokeWidth="1.5" />
                  <ellipse cx="295" cy="175" rx="61" ry="71" fill="url(#lungLobeGrad)" stroke="#F472B6" strokeWidth="2.5" />
                  <line x1="240" y1="175" x2="352" y2="182" stroke="#FDA4AF" strokeOpacity="0.45" strokeWidth="1.5" />
                  <path d="M 85 268 Q 215 230 345 268" fill="none" stroke="url(#muscleBellyGrad)" strokeWidth="14" strokeLinecap="round" />
                  {/* Alveoli inset */}
                  <circle cx="418" cy="172" r="45" fill="#0F172A" stroke="#38BDF8" strokeWidth="2" />
                  <circle cx="406" cy="160" r="14" fill="#FECDD3" stroke="#FB7185" strokeWidth="1.5" />
                  <circle cx="430" cy="162" r="14" fill="#FECDD3" stroke="#FB7185" strokeWidth="1.5" />
                  <circle cx="418" cy="184" r="15" fill="#FECDD3" stroke="#FB7185" strokeWidth="1.5" />
                </g>
              )}

              {/* 4: Brain & Myelinated Motor Neuron */}
              {activeModel.id === 'nervous_neuron' && (
                <g>
                  <ellipse cx="105" cy="78" rx="54" ry="35" fill="url(#brainCortexGrad)" stroke="#F43F5E" strokeWidth="2.5" />
                  <path d="M 65 72 Q 85 58 105 72 T 145 72 M 70 90 Q 95 78 118 90 T 142 86" fill="none" stroke="#9F1239" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" />
                  <circle cx="74" cy="104" r="16" fill="#E11D48" stroke="#FDA4AF" strokeWidth="1.5" />
                  {/* Soma & Dendrites */}
                  <path d="M 162 192 L 75 155 M 162 192 L 68 192 M 162 192 L 78 232 M 162 192 L 105 250" stroke="#818CF8" strokeWidth="4" strokeLinecap="round" />
                  <circle cx="162" cy="192" r="32" fill="#4338CA" stroke="#A5B4FC" strokeWidth="2.5" />
                  <circle cx="162" cy="192" r="12" fill="#FACC15" />
                  {/* Axon + Myelin */}
                  <line x1="194" y1="192" x2="435" y2="192" stroke="#38BDF8" strokeWidth="6" />
                  {[225, 290, 355].map((mx) => (
                    <rect key={mx} x={mx} y="177" width="46" height="30" rx="12" fill="#FDE047" stroke="#F59E0B" strokeWidth="2" />
                  ))}
                  {/* Synaptic Terminals */}
                  <path d="M 435 192 L 480 160 M 435 192 L 485 192 M 435 192 L 478 225" stroke="#38BDF8" strokeWidth="3.5" />
                  <circle cx="482" cy="160" r="8" fill="#22C55E" />
                  <circle cx="488" cy="192" r="8" fill="#22C55E" />
                  <circle cx="480" cy="225" r="8" fill="#22C55E" />
                </g>
              )}

              {/* 5: Human Digestive System */}
              {activeModel.id === 'digestive_system' && (
                <g>
                  <line x1="265" y1="24" x2="265" y2="95" stroke="#FB7185" strokeWidth="14" strokeLinecap="round" />
                  <polygon points="150,92 248,92 175,152" fill="url(#liverGrad)" stroke="#B91C1C" strokeWidth="2" />
                  <circle cx="195" cy="142" r="10" fill="#16A34A" stroke="#86EFAC" strokeWidth="1.5" />
                  <path d="M 265 92 C 345 92 365 155 295 162 C 255 165 245 140 265 115" fill="url(#stomachGrad)" stroke="#FDA4AF" strokeWidth="2.5" />
                  <rect x="230" y="152" width="76" height="18" rx="9" fill="#FACC15" stroke="#CA8A04" strokeWidth="1.5" />
                  <rect x="160" y="178" width="210" height="104" rx="22" fill="none" stroke="#B45309" strokeWidth="22" />
                  <path d="M 205 202 Q 265 188 315 205 Q 205 225 320 238 Q 210 255 310 262" fill="none" stroke="#FDA4AF" strokeWidth="12" strokeLinecap="round" />
                </g>
              )}

              {/* 6: Insect-Pollinated Flower */}
              {activeModel.id === 'flower_reproduction' && (
                <g>
                  {[0, 1, 2, 3, 4].map((i) => {
                    const ang = (i - 2) * 0.42;
                    return (
                      <ellipse
                        key={i}
                        cx={270 + Math.sin(ang) * 105}
                        cy={140 - Math.cos(ang) * 40}
                        rx="46"
                        ry="78"
                        transform={`rotate(${ang * 38} ${270 + Math.sin(ang) * 105} ${140 - Math.cos(ang) * 40})`}
                        fill="url(#petalGrad)"
                        opacity="0.92"
                        stroke="#FDA4AF"
                        strokeWidth="2"
                      />
                    );
                  })}
                  <path d="M 185 205 Q 168 150 175 112 M 355 205 Q 372 150 365 112" fill="none" stroke="#FEF08A" strokeWidth="5" />
                  <ellipse cx="175" cy="112" rx="16" ry="9" fill="#F59E0B" />
                  <ellipse cx="365" cy="112" rx="16" ry="9" fill="#F59E0B" />
                  <line x1="270" y1="80" x2="270" y2="195" stroke="#86EFAC" strokeWidth="12" strokeLinecap="round" />
                  <ellipse cx="270" cy="76" rx="22" ry="10" fill="#FDE047" />
                  <ellipse cx="270" cy="208" rx="44" ry="38" fill="#4ADE80" stroke="#16A34A" strokeWidth="3" />
                  <circle cx="258" cy="204" r="9" fill="#FEF9C3" />
                  <circle cx="282" cy="204" r="9" fill="#FEF9C3" />
                  <path d="M 205 262 Q 270 242 335 262" fill="none" stroke="#22C55E" strokeWidth="14" strokeLinecap="round" />
                  <line x1="270" y1="255" x2="270" y2="305" stroke="#15803D" strokeWidth="12" />
                </g>
              )}

              {/* 7: Animal Cell */}
              {activeModel.id === 'animal_cell' && (
                <g>
                  <ellipse cx="270" cy="165" rx="215" ry="125" fill="url(#cytoplasmGrad)" stroke="#22C55E" strokeWidth="4" />
                  <ellipse cx="270" cy="165" rx="205" ry="116" fill="none" stroke="#38BDF8" strokeDasharray="6 4" strokeWidth="1.5" />
                  <circle cx="240" cy="165" r="46" fill="#312E81" stroke="#818CF8" strokeWidth="3" />
                  <circle cx="245" cy="160" r="14" fill="#6366F1" />
                  <path d="M 190 120 Q 150 110 140 140 Q 170 148 188 135 Z" fill="#0E7490" stroke="#22D3EE" strokeWidth="1.5" />
                  <ellipse cx="385" cy="125" rx="34" ry="17" transform="rotate(-18 385 125)" fill="#9A3412" stroke="#FB923C" strokeWidth="2" />
                  <path d="M 325 225 Q 355 215 385 225 M 330 238 Q 355 228 380 238 M 335 250 Q 355 242 375 250" fill="none" stroke="#FACC15" strokeWidth="4" strokeLinecap="round" />
                  <circle cx="145" cy="245" r="16" fill="#9F1239" stroke="#FB7185" strokeWidth="2" />
                </g>
              )}

              {/* 8: Plant Cell */}
              {activeModel.id === 'plant_cell' && (
                <g>
                  <polygon points="85,45 455,45 495,160 455,275 85,275 45,160" fill="#14532D" stroke="#22C55E" strokeWidth="6" />
                  <polygon points="96,57 444,57 480,160 444,263 96,263 60,160" fill="#166534" stroke="#86EFAC" strokeWidth="2" />
                  <ellipse cx="265" cy="185" rx="115" ry="62" fill="#0369A1" stroke="#38BDF8" strokeWidth="2.5" opacity="0.88" />
                  <ellipse cx="150" cy="115" rx="30" ry="15" fill="#15803D" stroke="#4ADE80" strokeWidth="2" />
                  <ellipse cx="360" cy="105" rx="28" ry="14" fill="#15803D" stroke="#4ADE80" strokeWidth="2" />
                  <circle cx="385" cy="245" r="28" fill="#4338CA" stroke="#A5B4FC" strokeWidth="2.5" />
                  <ellipse cx="165" cy="255" rx="26" ry="13" fill="#9A3412" stroke="#FB923C" strokeWidth="2" />
                </g>
              )}

              {/* 9: Human Heart */}
              {activeModel.id === 'human_heart' && (
                <g>
                  <path d="M 270 285 C 165 250 115 180 135 120 C 155 75 220 80 265 115 C 300 75 375 75 395 125 C 415 185 355 255 270 285 Z" fill="url(#heartGrad)" stroke="#F87171" strokeWidth="3" />
                  <line x1="255" y1="120" x2="268" y2="278" stroke="#FCA5A5" strokeWidth="5" strokeLinecap="round" />
                  <ellipse cx="178" cy="140" rx="36" ry="26" fill="#1D4ED8" opacity="0.72" />
                  <ellipse cx="192" cy="222" rx="42" ry="38" fill="#1E40AF" opacity="0.78" />
                  <ellipse cx="325" cy="135" rx="36" ry="26" fill="#DC2626" opacity="0.82" />
                  <ellipse cx="315" cy="230" rx="44" ry="42" fill="#B91C1C" opacity="0.86" />
                  <path d="M 275 125 C 275 50 220 55 220 100" fill="none" stroke="#EF4444" strokeWidth="18" strokeLinecap="round" />
                </g>
              )}

              {/* 10: Mammalian Nephron */}
              {activeModel.id === 'nephron' && (
                <g>
                  <circle cx="115" cy="115" r="34" fill="#1E293B" stroke="#FACC15" strokeWidth="4" />
                  <circle cx="115" cy="115" r="18" fill="#DC2626" opacity="0.88" />
                  <path
                    d="M 149 115 Q 185 80 215 105 Q 245 130 245 255 Q 270 290 295 255 L 295 140 Q 335 110 385 135 L 395 275"
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <line x1="395" y1="75" x2="395" y2="290" stroke="#38BDF8" strokeWidth="14" strokeLinecap="round" />
                </g>
              )}

              {/* 11: Dicot Leaf Cross-Section */}
              {activeModel.id === 'leaf_flower' && (
                <g>
                  <rect x="65" y="55" width="410" height="24" rx="4" fill="#86EFAC" opacity="0.85" />
                  {[90, 145, 200, 255, 310].map((px) => (
                    <rect key={px} x={px} y="82" width="42" height="72" rx="6" fill="#16A34A" stroke="#4ADE80" strokeWidth="2" />
                  ))}
                  <circle cx="350" cy="170" r="34" fill="#1E293B" stroke="#F59E0B" strokeWidth="3" />
                  <circle cx="350" cy="158" r="12" fill="#EF4444" />
                  <circle cx="350" cy="182" r="12" fill="#38BDF8" />
                  {[110, 165, 225, 420].map((sx, idx) => (
                    <circle key={sx} cx={sx} cy={idx % 2 === 0 ? 195 : 210} r="22" fill="#15803D" stroke="#4ADE80" strokeWidth="2" />
                  ))}
                  <rect x="65" y="246" width="165" height="22" rx="4" fill="#86EFAC" opacity="0.85" />
                  <rect x="280" y="246" width="195" height="22" rx="4" fill="#86EFAC" opacity="0.85" />
                  <ellipse cx="255" cy="257" rx="18" ry="10" fill="#22C55E" stroke="#FFFFFF" strokeWidth="1.5" />
                </g>
              )}

              {/* Clickable Callout Pins */}
              {activeModel.parts.map((part, idx) => {
                const isSelected = part.id === selectedPartId;
                return (
                  <g
                    key={part.id}
                    onClick={() => handlePartClick(part)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={part.x}
                      cy={part.y}
                      r={isSelected ? 15 : 12}
                      fill={isSelected ? '#22C55E' : '#0F172A'}
                      stroke="#FFFFFF"
                      strokeWidth="2.5"
                    />
                    <text
                      x={part.x}
                      y={part.y + 4}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11"
                      fontWeight="700"
                    >
                      {idx + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
              )}
            </div>
          )}

          {/* Real Anatomical Photograph & Real Medical/Biology Video (Always visible for Human Anatomy, Heart, Lungs & all specimens) */}
          {(() => {
            const mediaKey = activeModel.id.toLowerCase();
            const bioMedia = bioMediaMap[mediaKey];
            const isLoadingMedia = loadingBioMediaId === mediaKey && !bioMedia;

            const galleryList: AnatomyGalleryImage[] = (
              bioMedia?.galleryImages && bioMedia.galleryImages.length > 0
                ? bioMedia.galleryImages
                : bioMedia?.imageUrl
                ? [
                    {
                      url: bioMedia.imageUrl,
                      caption: bioMedia.imageCaption || activeModel.title,
                      sourceName: 'Wikimedia Commons',
                      mediaType: 'Real Photograph' as VisualMediaAuthenticityType,
                    },
                  ]
                : []
            ).filter((g) => !brokenBioImgs[g.url]);

            const activeImg = galleryList[selectedBioGalleryIdx] || galleryList[0];

            const structuredVideos: ChatExplanationVideo[] =
              bioMedia?.videos && bioMedia.videos.length > 0
                ? bioMedia.videos
                : bioMedia?.videoSources && bioMedia.videoSources.length > 0
                ? [
                    {
                      title: activeModel.title,
                      description: bioMedia.videoCaption || `Real video clip for ${activeModel.title}`,
                      sourceName: 'Wikimedia Commons',
                      originalUrl: bioMedia.wikimediaVideoSearchUrl || '',
                      videoUrl: bioMedia.videoSources[0].url,
                      videoSources: bioMedia.videoSources,
                      videoKind: 'Educational Anatomy Video',
                    },
                  ]
                : [];

            const activeVid = structuredVideos[selectedBioVideoIdx] || structuredVideos[0];
            const videoSources = (activeVid?.videoSources || bioMedia?.videoSources || []).filter(
              (s) => !brokenBioVideos[s.url]
            );
            const fallbackSingleVidUrl =
              activeVid?.videoUrl && !brokenBioVideos[activeVid.videoUrl] ? activeVid.videoUrl : undefined;
            const canPlayVideo = videoSources.length > 0 || Boolean(fallbackSingleVidUrl);

            const wikiLink =
              bioMedia?.wikipediaUrl ||
              `https://en.wikipedia.org/wiki/${encodeURIComponent(activeModel.title.replace(/\s+/g, '_'))}`;
            const wikimediaSearch =
              bioMedia?.wikimediaVideoSearchUrl ||
              `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(
                `${activeModel.title} filetype:video`
              )}&title=Special:MediaSearch&type=video`;

            return (
              <section className="bio-card-contain rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Real Specimen Photos &amp; Real Anatomy Videos
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      Multi-source biomedical photography, labelled textbooks plates, and verified clinical/microscopy footage for {activeModel.title}.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleAnatomySearch(activeModel.title)}
                      className="text-xs font-bold text-[#22C55E] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Open Full Organ Dossier →
                    </button>
                    <a
                      href={wikiLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                    >
                      <span>Wikipedia</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {isLoadingMedia ? (
                  <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#11141B] p-6 flex items-center justify-center gap-2.5 text-xs text-slate-600 dark:text-zinc-300">
                    <Loader2 className="w-4 h-4 animate-spin text-[#22C55E]" />
                    <span>Loading multi-source anatomical images &amp; clinical videos for {activeModel.title}...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                    {/* Real Image Card + Multi-Source Gallery Strip */}
                    <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#0D1017] overflow-hidden flex flex-col justify-between">
                      <div className="px-3.5 py-2 border-b border-slate-200 dark:border-[#27272A] flex items-center justify-between gap-2 text-xs">
                        <div className="inline-flex items-center gap-1.5 min-w-0">
                          <ImageIcon className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border truncate ${getMediaTypeBadgeStyle(
                              activeImg?.mediaType
                            )}`}
                          >
                            {activeImg?.mediaType || 'Specimen Image'}
                          </span>
                        </div>
                        {activeImg && (
                          <button
                            type="button"
                            onClick={() =>
                              openLightbox({
                                url: activeImg.url,
                                title: activeModel.title,
                                subtitle: `${activeImg.mediaType} · ${activeImg.sourceName}`,
                                sourceUrl: activeImg.sourceUrl || activeImg.url,
                                mediaType: activeImg.mediaType,
                              })
                            }
                            className="inline-flex items-center gap-1 font-semibold text-[#22C55E] hover:underline cursor-pointer shrink-0"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                            <span>Zoom</span>
                          </button>
                        )}
                      </div>

                      {activeImg ? (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            openLightbox({
                              url: activeImg.url,
                              title: activeModel.title,
                              subtitle: `${activeImg.mediaType} · ${activeImg.sourceName}`,
                              sourceUrl: activeImg.sourceUrl || activeImg.url,
                              mediaType: activeImg.mediaType,
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openLightbox({
                                url: activeImg.url,
                                title: activeModel.title,
                                subtitle: `${activeImg.mediaType} · ${activeImg.sourceName}`,
                                sourceUrl: activeImg.sourceUrl || activeImg.url,
                                mediaType: activeImg.mediaType,
                              });
                            }
                          }}
                          className="relative h-56 sm:h-64 bg-[#090D14] flex items-center justify-center overflow-hidden cursor-zoom-in group"
                          title="Tap to inspect & zoom anatomical image"
                        >
                          <img
                            src={activeImg.url}
                            alt={`${activeModel.title} — ${activeImg.mediaType}`}
                            referrerPolicy="no-referrer"
                            className="max-w-full max-h-full w-auto h-auto object-contain select-none"
                            onError={() =>
                              setBrokenBioImgs((prev) => ({
                                ...prev,
                                [activeImg.url]: true,
                              }))
                            }
                          />
                        </div>
                      ) : (
                        <div className="h-56 sm:h-64 flex flex-col items-center justify-center p-4 text-center text-xs text-slate-500 dark:text-zinc-400">
                          <ImageIcon className="w-7 h-7 text-slate-400 mb-2" />
                          <span>Real anatomical image unavailable right now.</span>
                        </div>
                      )}

                      {galleryList.length > 1 && (
                        <div className="px-3 py-2 border-t border-slate-200 dark:border-[#27272A] flex items-center gap-2 overflow-x-auto bg-white dark:bg-[#0A0A0A]">
                          {galleryList.map((item, idx) => (
                            <button
                              key={`${item.url}-${idx}`}
                              type="button"
                              onClick={() => setSelectedBioGalleryIdx(idx)}
                              title={`${item.mediaType} · ${item.sourceName}`}
                              className={`w-12 h-10 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer bg-[#090D14] ${
                                idx === selectedBioGalleryIdx
                                  ? 'border-[#22C55E]'
                                  : 'border-transparent opacity-70 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={item.url}
                                alt={item.caption}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-[#27272A] flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-zinc-300">
                        <span className="line-clamp-2">
                          {activeImg?.caption || bioMedia?.imageCaption || activeModel.title}
                          {activeImg?.sourceName ? ` · Source: ${activeImg.sourceName}` : ''}
                        </span>
                        {activeImg && (
                          <a
                            href={activeImg.sourceUrl || activeImg.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#22C55E] hover:underline shrink-0 whitespace-nowrap"
                          >
                            <span>Source</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Real Video Card + Clip Switcher */}
                    <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#0D1017] overflow-hidden flex flex-col justify-between">
                      <div className="px-3.5 py-2 border-b border-slate-200 dark:border-[#27272A] flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-200 truncate">
                          <Video className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                          <span className="truncate">{activeVid?.title || 'Real Anatomy Video'}</span>
                        </span>
                        <a
                          href={activeVid?.originalUrl || wikimediaSearch}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                        >
                          <span>Original Link</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      {canPlayVideo ? (
                        <div className="h-56 sm:h-64 bg-black flex items-center justify-center">
                          <video
                            key={videoSources[0]?.url || fallbackSingleVidUrl}
                            controls
                            playsInline
                            preload="metadata"
                            poster={activeImg?.url || bioMedia?.imageUrl}
                            onError={() => {
                              const kUrl = videoSources[0]?.url || fallbackSingleVidUrl;
                              if (kUrl) {
                                setBrokenBioVideos((prev) => ({
                                  ...prev,
                                  [kUrl]: true,
                                }));
                              }
                            }}
                            className="w-full h-full object-contain bg-black"
                          >
                            {videoSources.length > 0 ? (
                              videoSources.map((src, idx, arr) => (
                                <source
                                  key={src.url}
                                  src={src.url}
                                  type={src.mime}
                                  onError={
                                    idx === arr.length - 1
                                      ? () =>
                                          setBrokenBioVideos((prev) => ({
                                            ...prev,
                                            [videoSources[0].url]: true,
                                          }))
                                      : undefined
                                  }
                                />
                              ))
                            ) : (
                              <source src={fallbackSingleVidUrl} />
                            )}
                          </video>
                        </div>
                      ) : (
                        <div className="h-56 sm:h-64 flex flex-col items-center justify-center p-4 text-center text-xs text-slate-500 dark:text-zinc-400 gap-2">
                          <Video className="w-7 h-7 text-slate-400" />
                          <span>No playable clinical video stream right now.</span>
                          <a
                            href={activeVid?.originalUrl || wikimediaSearch}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#22C55E] hover:underline"
                          >
                            <span>Watch on Original Source</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}

                      {structuredVideos.length > 1 && (
                        <div className="px-3 py-1.5 border-t border-slate-200 dark:border-[#27272A] flex items-center gap-1.5 overflow-x-auto bg-white dark:bg-[#0A0A0A]">
                          {structuredVideos.map((vid, idx) => (
                            <button
                              key={`${vid.title}-${idx}`}
                              type="button"
                              onClick={() => setSelectedBioVideoIdx(idx)}
                              className={`px-2 py-1 rounded text-[10px] font-bold whitespace-nowrap cursor-pointer ${
                                idx === selectedBioVideoIdx
                                  ? 'bg-[#22C55E] text-white'
                                  : 'bg-slate-100 dark:bg-[#18181B] text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              Clip {idx + 1}: {vid.videoKind || 'Video'}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-[#27272A] flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-zinc-300">
                        <span className="line-clamp-2">
                          {activeVid?.description || bioMedia?.videoCaption || `Real video clip for ${activeModel.title}`}
                        </span>
                        <a
                          href={wikimediaSearch}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-600 dark:text-sky-400 font-semibold hover:underline shrink-0 whitespace-nowrap"
                        >
                          More Clips →
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                {bioMedia?.citations && bioMedia.citations.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-[#27272A] flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-bold text-slate-500 dark:text-zinc-400">Sources:</span>
                    {bioMedia.citations.map((cit, idx) => (
                      <a
                        key={idx}
                        href={cit.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        <span>{cit.name}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}

                {(['human_heart', 'respiratory_system', 'human_anatomy_full', 'digestive_system'].includes(
                  activeModel.id
                ) || Boolean(bioMedia?.imageUrl)) && (
                  <BioAudioCard
                    mode="anatomy"
                    specimenId={activeModel.id}
                    commonName={activeModel.title}
                    title={`Clinical Auscultation & Body Sounds · ${activeModel.title}`}
                  />
                )}
              </section>
            );
          })()}
        </div>

        {/* Right: Structure Inspector & Index */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs text-[#22C55E] font-bold">
              <Microscope className="w-4 h-4" />
              <span>Selected Structure</span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{selectedPart.name}</h3>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-3.5">
                <div className="font-bold text-slate-900 dark:text-white mb-1">Structural Features</div>
                <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">{selectedPart.structure}</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-[#27272A] bg-slate-50 dark:bg-[#121216] p-3.5">
                <div className="font-bold text-slate-900 dark:text-white mb-1">Biological Function</div>
                <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">{selectedPart.functionSummary}</p>
              </div>
              <div className="rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/10 p-3.5">
                <div className="font-bold text-[#22C55E] mb-1">WAEC / JAMB / JUPEB Exam Focus</div>
                <p className="text-slate-800 dark:text-zinc-200 leading-relaxed">{selectedPart.examNote}</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-[#27272A] bg-white dark:bg-[#0A0A0A] p-4 space-y-2">
            <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">
              Labelled Structures Index ({activeModel.parts.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
              {activeModel.parts.map((part, idx) => (
                <button
                  key={part.id}
                  type="button"
                  onClick={() => handlePartClick(part)}
                  className={`text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-colors ${
                    part.id === selectedPartId
                      ? 'bg-[#22C55E] text-white'
                      : 'border border-slate-200 dark:border-[#27272A] text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#18181B]'
                  }`}
                >
                  <span className="font-mono font-bold tabular-nums">{idx + 1}.</span>
                  <span className="truncate">{part.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Generalized Anatomical Image Zoom Lightbox Modal */}
      {lightboxItem && !brokenBioImgs[lightboxItem.url] && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect anatomical image for ${lightboxItem.title}`}
        >
          <div className="px-4 py-3 border-b border-white/15 flex flex-wrap items-center justify-between gap-2 text-white">
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{lightboxItem.title}</div>
              {lightboxItem.subtitle && (
                <div className="text-xs text-emerald-400 truncate">{lightboxItem.subtitle}</div>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {lightboxItem.sourceUrl && (
                <a
                  href={lightboxItem.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <span>Original Source</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setBioLightboxZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                disabled={bioLightboxZoom <= 1}
                aria-label="Zoom out specimen image"
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-mono tabular-nums min-w-[48px] text-center">
                {Math.round(bioLightboxZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setBioLightboxZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                disabled={bioLightboxZoom >= 3}
                aria-label="Zoom in specimen image"
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {bioLightboxZoom > 1 && (
                <button
                  type="button"
                  onClick={() => setBioLightboxZoom(1)}
                  aria-label="Reset zoom"
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLightboxItem(null);
                  setBioLightboxZoom(1);
                }}
                aria-label="Close specimen viewer"
                className="ml-1 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>
          </div>
          <div
            className="flex-1 overflow-auto flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setLightboxItem(null);
                setBioLightboxZoom(1);
              }
            }}
          >
            <img
              src={lightboxItem.url}
              alt={lightboxItem.title}
              referrerPolicy="no-referrer"
              style={{ transform: `scale(${bioLightboxZoom})`, transformOrigin: 'center center' }}
              className="max-w-full max-h-[82vh] object-contain transition-transform duration-150 select-none"
            />
          </div>
        </div>
      )}

      {isVisualQuizOpen && (
        <VisualBioQuizModal
          mode="anatomy"
          onClose={() => setIsVisualQuizOpen(false)}
        />
      )}
    </div>
  );
};
