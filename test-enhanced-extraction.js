// Test the enhanced PDF extraction methods
const fs = require('fs');
const { PdfToCsv } = require('./dist/nodes/PdfToCsv/PdfToCsv.node.js');

console.log('🔬 Testing Enhanced PDF Structure Detection...\n');

const testFiles = [
    '/mnt/c/users/jie/desktop/PDFtoCSV/Test/testDOC.pdf',
    '/mnt/c/users/jie/desktop/PDFtoCSV/Test/1. 2024 CTA3 PVC.pdf',
    '/mnt/c/users/jie/desktop/PDFtoCSV/Test/getjobid28351.pdf'
];

async function testEnhancedExtraction() {
    for (const filePath of testFiles) {
        console.log(`\n📄 Testing: ${filePath.split('/').pop()}`);
        
        if (!fs.existsSync(filePath)) {
            console.log(`❌ File not found: ${filePath}`);
            continue;
        }
        
        try {
            const pdfBuffer = fs.readFileSync(filePath);
            console.log(`   File size: ${pdfBuffer.length} bytes`);
            
            // Test our new smart extraction method
            const options = {
                timeout: 30000,
                memoryLimit: 512 * 1024 * 1024, // 512MB
                enablePageAware: true,
                enableChineseTextGrouping: true,
                minTextDensity: 0.1,
                detectImagePdf: true,
                useAdvancedTableDetection: true,
                enablePythonFallback: false  // Disable for now
            };
            
            console.log('🧠 Running smart extraction method selection...');
            const startTime = Date.now();
            
            const result = await PdfToCsv.extractWithSmartMethod(pdfBuffer, options);
            
            const endTime = Date.now();
            const extractionTime = endTime - startTime;
            
            console.log(`✅ Extraction completed in ${extractionTime}ms`);
            console.log(`📊 Results: ${result.length} rows extracted`);
            
            if (result.length > 0) {
                console.log(`📝 Sample content (first 3 rows):`);
                result.slice(0, 3).forEach((row, idx) => {
                    console.log(`   Row ${idx + 1}: [${row.join(' | ')}]`);
                });
                
                // Check for table structure quality
                const avgCols = result.reduce((sum, row) => sum + row.length, 0) / result.length;
                const consistency = result.filter(row => Math.abs(row.length - avgCols) <= 1).length / result.length;
                
                console.log(`📈 Quality metrics:`);
                console.log(`   - Average columns per row: ${avgCols.toFixed(1)}`);
                console.log(`   - Column consistency: ${(consistency * 100).toFixed(1)}%`);
                console.log(`   - Structure preservation: ${consistency > 0.8 ? '✅ Good' : consistency > 0.6 ? '⚠️ Fair' : '❌ Poor'}`);
            } else {
                console.log(`❌ No data extracted - PDF may be image-based or corrupted`);
            }
            
        } catch (error) {
            console.error(`❌ Extraction failed: ${error.message}`);
        }
    }
}

testEnhancedExtraction().then(() => {
    console.log('\n🎉 Enhanced extraction testing completed!');
}).catch(error => {
    console.error(`Fatal error: ${error.message}`);
});