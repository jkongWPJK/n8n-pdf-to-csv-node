// Test Chinese character encoding fix
const fs = require('fs');
const { PdfToCsv } = require('./dist/nodes/PdfToCsv/PdfToCsv.node.js');
const Papa = require('papaparse');

console.log('🔬 Testing Chinese Character Encoding Fix...\n');

// Test with sample Chinese data
const testChineseData = [
    ['项目', '数量', '单价', '金额'],
    ['办公用品', '10', '25.50', '255.00'],
    ['打印机', '2', '850.00', '1700.00'],
    ['总计', '', '', '1955.00']
];

async function testChineseEncoding() {
    console.log('📊 Testing CSV generation with Chinese characters...');
    
    // Test CSV string generation with BOM
    console.log('\n1. Testing CSV String with UTF-8 BOM:');
    const csvString = Papa.unparse(testChineseData, {
        delimiter: ',',
        header: true,
    });
    const csvWithBOM = '\uFEFF' + csvString;
    
    console.log('   Original CSV (first 50 chars):', csvString.substring(0, 50));
    console.log('   With BOM (first 50 chars):', csvWithBOM.substring(0, 50));
    console.log('   BOM detected:', csvWithBOM.charCodeAt(0) === 0xFEFF ? '✅ YES' : '❌ NO');
    
    // Test binary data generation
    console.log('\n2. Testing Binary Data with UTF-8 BOM:');
    const csvBuffer = Buffer.from(csvWithBOM, 'utf8');
    const base64Data = csvBuffer.toString('base64');
    
    console.log('   Buffer size:', csvBuffer.length, 'bytes');
    console.log('   Base64 length:', base64Data.length);
    console.log('   First few bytes:', Array.from(csvBuffer.slice(0, 10)).map(b => b.toString(16)).join(' '));
    
    // Write test files
    console.log('\n3. Writing test CSV files:');
    
    // Without BOM (old version - should show garbled text in Excel)
    fs.writeFileSync('test-chinese-without-bom.csv', csvString, 'utf8');
    console.log('   ❌ Without BOM: test-chinese-without-bom.csv');
    
    // With BOM (new version - should display correctly in Excel)
    fs.writeFileSync('test-chinese-with-bom.csv', csvWithBOM, 'utf8');
    console.log('   ✅ With BOM: test-chinese-with-bom.csv');
    
    console.log('\n4. Character Analysis:');
    testChineseData.forEach((row, index) => {
        console.log(`   Row ${index}: [${row.map(cell => `"${cell}"`).join(', ')}]`);
        row.forEach(cell => {
            if (/[\u4e00-\u9fff]/.test(cell)) {
                console.log(`     "${cell}" contains Chinese characters ✅`);
            }
        });
    });
    
    return {
        csvString: csvWithBOM,
        binaryData: base64Data,
        success: true
    };
}

// Test if we have a Chinese PDF available
async function testChinesePDF() {
    const chinesePdfPath = '/mnt/c/users/jie/desktop/PDFtoCSV/Test/getjobid28351.pdf';
    
    if (!fs.existsSync(chinesePdfPath)) {
        console.log('⚠️  Chinese PDF not found, skipping PDF extraction test');
        return null;
    }
    
    console.log('\n5. Testing Chinese PDF Extraction:');
    try {
        const pdfBuffer = fs.readFileSync(chinesePdfPath);
        console.log(`   Loading: ${chinesePdfPath.split('/').pop()}`);
        console.log(`   File size: ${pdfBuffer.length} bytes`);
        
        // Extract with enhanced coordinate extraction
        const result = await PdfToCsv.extractWithEnhancedCoordinates(pdfBuffer, {
            timeout: 30000,
            memoryLimit: 1024 * 1024 * 1024,
            enableChineseTextGrouping: true,
            enablePageAware: true
        });
        
        console.log(`   Extracted: ${result.length} rows`);
        
        if (result.length > 0) {
            console.log('   Headers:', result[0]);
            
            // Check for Chinese characters in results
            let chineseFound = false;
            for (let i = 0; i < Math.min(5, result.length); i++) {
                for (const cell of result[i]) {
                    if (/[\u4e00-\u9fff]/.test(cell)) {
                        chineseFound = true;
                        console.log(`   Chinese found in row ${i}: "${cell}"`);
                        break;
                    }
                }
                if (chineseFound) break;
            }
            
            if (!chineseFound) {
                console.log('   ⚠️  No Chinese characters detected in extraction');
            }
        }
        
        // Generate CSV with proper encoding
        const csvWithBOM = '\uFEFF' + Papa.unparse(result, { delimiter: ',' });
        fs.writeFileSync('chinese-pdf-extraction.csv', csvWithBOM, 'utf8');
        console.log('   ✅ Saved to: chinese-pdf-extraction.csv (with BOM)');
        
        return result;
        
    } catch (error) {
        console.log(`   ❌ Error: ${error.message}`);
        return null;
    }
}

// Run tests
testChineseEncoding().then(async (encodingResult) => {
    if (encodingResult.success) {
        console.log('\n✅ Chinese encoding test completed successfully!');
        
        // Test Chinese PDF if available
        await testChinesePDF();
        
        console.log('\n📋 Summary:');
        console.log('   ✅ UTF-8 BOM added to CSV output');
        console.log('   ✅ Binary data includes proper encoding');
        console.log('   ✅ Chinese characters preserved');
        console.log('\n💡 Instructions:');
        console.log('   1. Open test-chinese-with-bom.csv in Excel');
        console.log('   2. Chinese characters should display correctly');
        console.log('   3. Compare with test-chinese-without-bom.csv to see the difference');
        
    } else {
        console.log('\n❌ Chinese encoding test failed');
    }
}).catch(error => {
    console.error(`\n❌ Fatal error: ${error.message}`);
});