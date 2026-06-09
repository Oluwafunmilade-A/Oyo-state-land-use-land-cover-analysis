// =====================================================
// OYO STATE LULC CLASSIFICATION FOR 1999 ONLY
// USING LANDSAT 5 TM
// =====================================================


// -----------------------------------------------------
// 1. LOAD OYO STATE BOUNDARY
// -----------------------------------------------------

var nigeria = ee.FeatureCollection("FAO/GAUL/2015/level1")
  .filter(ee.Filter.eq('ADM0_NAME', 'Nigeria'));

var stateName = 'Oyo';

var studyArea = nigeria.filter(
  ee.Filter.eq('ADM1_NAME', stateName)
);

var aoi = studyArea.geometry();

Map.centerObject(aoi, 8);

// Display Oyo State boundary as outline only
Map.addLayer(
  studyArea.style({
    color: 'red',
    fillColor: '00000000',
    width: 2
  }),
  {},
  'Oyo State Boundary'
);


// -----------------------------------------------------
// 2. SET DATE RANGE FOR 1994 ONLY
// -----------------------------------------------------

var startDate = '1999-01-01';
var endDate = '1999-12-31';

print('Analysis period:', startDate, 'to', endDate);


// -----------------------------------------------------
// 3. LOAD LANDSAT 5 TM IMAGERY FOR 1994
// -----------------------------------------------------

var landsat = ee.ImageCollection('LANDSAT/LT05/C02/T1_TOA')
  .filterBounds(aoi)
  .filterDate(startDate, endDate)
  .filter(ee.Filter.lt('CLOUD_COVER', 80))
  .sort('CLOUD_COVER');

print('Number of Landsat 5 images:', landsat.size());
print('First Landsat image:', landsat.first());


// -----------------------------------------------------
// 4. CREATE MOSAIC COMPOSITE
// -----------------------------------------------------

var composite = landsat.mosaic().clip(aoi);


// -----------------------------------------------------
// 5. DISPLAY FALSE COLOUR COMPOSITE
// Landsat 5 false colour = B4, B3, B2
// Vegetation appears red
// -----------------------------------------------------

Map.addLayer(
  composite,
  {
    bands: ['B4', 'B3', 'B2'],
    min: 0.00,
    max: 0.15,
    gamma: 2.0
  },
  'Oyo 1994 False Colour Composite'
);

// =====================================================
// IMPORTANT:
// Before running classification,
// create training polygons in GEE and rename them EXACTLY:
//
// Waterbody
// Built_up
// Thick_vegetation
// Bareland
// Light_vegetation
// Farmland
// =====================================================


// -----------------------------------------------------
// 7. ASSIGN CLASS VALUES TO TRAINING POLYGONS
// -----------------------------------------------------

Water = Water.map(function(feature) {
  return feature.set('landcover', 1);
});

Built_Up = Built_Up.map(function(feature) {
  return feature.set('landcover', 2);
});

Bareland = Bareland.map(function(feature) {
  return feature.set('landcover', 3);
});

Forest = Forest.map(function(feature) {
  return feature.set('landcover', 4);
});

Sparse_Vegetation = Sparse_Vegetation.map(function(feature) {
  return feature.set('landcover', 5);
});

Farmland = Farmland.map(function(feature) {
  return feature.set('landcover', 6);
});


// -----------------------------------------------------
// 8. MERGE ALL TRAINING POLYGONS
// -----------------------------------------------------

var trainingData = Water
  .merge(Built_Up)
  .merge(Bareland)
  .merge(Forest)
  .merge(Sparse_Vegetation)
  .merge(Farmland);

Map.addLayer(trainingData, {}, 'Training Polygons');


// -----------------------------------------------------
// 9. SELECT LANDSAT 5 BANDS FOR CLASSIFICATION
// -----------------------------------------------------

var bands = ['B1', 'B2', 'B3', 'B4', 'B5', 'B7'];


// -----------------------------------------------------
// 10. SAMPLE TRAINING DATA
// -----------------------------------------------------

var training = composite.select(bands).sampleRegions({
  collection: trainingData,
  properties: ['landcover'],
  scale: 30,
  tileScale: 4
});

print('Training samples preview:', training.limit(10));


// -----------------------------------------------------
// 11. TRAIN RANDOM FOREST CLASSIFIER
// -----------------------------------------------------

var classifier = ee.Classifier.smileRandomForest(100).train({
  features: training,
  classProperty: 'landcover',
  inputProperties: bands
});


// -----------------------------------------------------
// 12. CLASSIFY THE IMAGE
// -----------------------------------------------------

var classified = composite.select(bands)
  .classify(classifier)
  .clip(aoi);


// -----------------------------------------------------
// 13. DISPLAY CLASSIFIED LULC MAP
// -----------------------------------------------------

var classificationPalette = [
  '#0000FF', // 1 Water
  '#FF0000', // 2 Built-up
  '#006400', // 3 Bareland
  '#bcbcbc', // 4 Forest
  '#90EE90', // 5 Sparse_vegetation
  '#FFFF00'  // 6 Farmland
];

Map.addLayer(
  classified,
  {
    min: 1,
    max: 6,
    palette: classificationPalette
  },
  'Oyo LULC Classification 1999'
);


// -----------------------------------------------------
// 14. CALCULATE AREA OF EACH CLASS IN KM²
// -----------------------------------------------------

var areaImage = ee.Image.pixelArea()
  .divide(1000000)
  .addBands(classified);

var areaStats = areaImage.reduceRegion({
  reducer: ee.Reducer.sum().group({
    groupField: 1,
    groupName: 'landcover'
  }),
  geometry: aoi,
  scale: 30,
  maxPixels: 1e13
});

print('Area by class in km²:', areaStats);


// -----------------------------------------------------
// 15. CREATE AREA TABLE
// -----------------------------------------------------

var classAreas = ee.List(areaStats.get('groups'));

var areaTable = ee.FeatureCollection(
  classAreas.map(function(item) {
    item = ee.Dictionary(item);
    return ee.Feature(null, {
      landcover: item.get('landcover'),
      area_km2: item.get('sum')
    });
  })
);

print('Area table:', areaTable);


// -----------------------------------------------------
// 16. EXPORT CLASSIFIED IMAGE
// -----------------------------------------------------

Export.image.toDrive({
  image: classified.toInt8(),
  description: 'Oyo_LULC_1999',
  folder: 'GEE_Exports',
  fileNamePrefix: 'Oyo_LULC_1999',
  region: aoi,
  scale: 30,
  maxPixels: 1e13
});


// -----------------------------------------------------
// 17. EXPORT AREA TABLE
// -----------------------------------------------------

Export.table.toDrive({
  collection: areaTable,
  description: 'Oyo_Area_Table_1999',
  folder: 'GEE_Exports',
  fileNamePrefix: 'Oyo_Area_Table_1999',
  fileFormat: 'CSV'
});
