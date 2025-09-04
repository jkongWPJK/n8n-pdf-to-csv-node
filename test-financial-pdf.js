// Test specifically the financial PDF that had alignment issues
const fs = require('fs');
const { PdfToCsv } = require('./dist/nodes/PdfToCsv/PdfToCsv.node.js');

console.log('🔬 Testing Financial PDF with Improved Structure Detection...\n');

// Test the specific PDF that had the comparison issue from the original images
const testFile = '/mnt/c/users/jie/desktop/PDFtoCSV/Test/1. 2024 CTA3 PVC.pdf';

async function testFinancialPDF() {
    if (!fs.existsSync(testFile)) {
        console.log(`❌ File not found: ${testFile}`);
        return;
    }
    
    try {
        const pdfBuffer = fs.readFileSync(testFile);
        console.log(`📄 Testing: ${testFile.split('/').pop()}`);
        console.log(`   File size: ${pdfBuffer.length} bytes\n`);
        
        // Test specifically the enhanced coordinate extraction (which should have better column detection)
        const options = {
            timeout: 30000,
            memoryLimit: 512 * 1024 * 1024,
            enablePageAware: true,
            enableChineseTextGrouping: false, // This is English financial document
            minTextDensity: 0.1,
            detectImagePdf: true,
            useAdvancedTableDetection: true,
            enablePythonFallback: false
        };
        
        console.log('🎯 Testing Enhanced Coordinate Extraction with Financial Optimizations...');
        const startTime = Date.now();
        
        const result = await PdfToCsv.extractWithEnhancedCoordinates(pdfBuffer, options);
        
        const endTime = Date.now();
        console.log(`✅ Extraction completed in ${endTime - startTime}ms`);
        console.log(`📊 Results: ${result.length} rows extracted\n`);
        
        if (result.length > 0) {
            console.log(`📝 Headers and structure:`);
            console.log(`   Headers: [${result[0].join(' | ')}]`);
            
            console.log(`\n📝 Sample financial data (first 5 data rows):`);
            result.slice(1, 6).forEach((row, idx) => {
                console.log(`   Row ${idx + 1}: [${row.join(' | ')}]`);
            });
            
            // Analyze table structure quality
            const headers = result[0];
            const dataRows = result.slice(1);
            
            console.log(`\n📈 Table Structure Analysis:`);
            console.log(`   - Column count: ${headers.length}`);
            console.log(`   - Data rows: ${dataRows.length}`);
            
            // Check column consistency
            const consistentRows = dataRows.filter(row => row.length === headers.length).length;
            const consistency = dataRows.length > 0 ? (consistentRows / dataRows.length * 100).toFixed(1) : 0;
            console.log(`   - Column consistency: ${consistency}%`);
            
            // Check data completeness
            const totalCells = dataRows.length * headers.length;
            const filledCells = dataRows.reduce((count, row) => 
                count + row.filter(cell => cell && cell.toString().trim() !== '').length, 0
            );
            const completeness = totalCells > 0 ? (filledCells / totalCells * 100).toFixed(1) : 0;
            console.log(`   - Data completeness: ${completeness}%`);
            
            // Check for financial data patterns
            let numericColumns = 0;
            for (let colIndex = 0; colIndex < headers.length; colIndex++) {
                const columnData = dataRows.map(row => row[colIndex] || '').filter(cell => cell.trim() !== '');
                const numericCount = columnData.filter(cell => /\d/.test(cell)).length;
                if (columnData.length > 0 && numericCount / columnData.length >= 0.5) {
                    numericColumns++;
                }
            }
            console.log(`   - Numeric columns detected: ${numericColumns} of ${headers.length}`);
            
            // Overall assessment
            const overallQuality = (parseFloat(consistency) + parseFloat(completeness)) / 2;
            console.log(`\n🎯 Overall Quality Score: ${overallQuality.toFixed(1)}%`);
            
            if (overallQuality >= 80) {
                console.log(`✅ Excellent structure preservation!`);
            } else if (overallQuality >= 60) {
                console.log(`⚠️  Good structure, but room for improvement`);
            } else {
                console.log(`❌ Structure needs significant improvement`);
            }
            
        } else {
            console.log(`❌ No data extracted`);
        }
        
    } catch (error) {
        console.error(`❌ Test failed: ${error.message}`);
    }
}

testFinancialPDF().then(() => {
    console.log('\n🎉 Financial PDF testing completed!');
}).catch(error => {
    console.error(`Fatal error: ${error.message}`);
});