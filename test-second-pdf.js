// Test just the second PDF that's causing issues
const fs = require('fs');
const pdfreader = require('pdfreader');

console.log('🔍 Analyzing problematic second PDF...\n');

const testFile = '/mnt/c/users/jie/desktop/PDFtoCSV/Test/testDOC.pdf';

async function quickAnalyzePDF(filePath) {
    console.log(`📄 Quick analysis of: ${filePath.split('/').pop()}`);
    
    const pdfBuffer = fs.readFileSync(filePath);
    console.log(`File size: ${pdfBuffer.length} bytes`);
    
    return new Promise((resolve, reject) => {
        const items = [];
        let pageCount = 0;
        let itemCount = 0;
        const timeout = setTimeout(() => {
            console.log(`⚠️  Analysis timeout after 10 seconds`);
            console.log(`   Processed ${itemCount} items across ${pageCount} pages so far`);
            console.log(`   This suggests the PDF is very complex or problematic`);
            resolve({
                timeout: true,
                items: itemCount,
                pages: pageCount,
                sampleItems: items.slice(0, 10)
            });
        }, 10000);
        
        new pdfreader.PdfReader().parseBuffer(pdfBuffer, (err, item) => {
            if (err) {
                clearTimeout(timeout);
                console.log(`❌ PDF parsing error: ${err.message}`);
                reject(err);
                return;
            }
            
            if (!item) {
                // End of file
                clearTimeout(timeout);
                console.log(`\n✅ Analysis complete:`);
                console.log(`- Total pages: ${pageCount}`);
                console.log(`- Total text items: ${itemCount}`);
                
                if (itemCount === 0) {
                    console.log(`❌ No text found - this might be an image-based PDF`);
                } else if (itemCount > 10000) {
                    console.log(`⚠️  Very high item count - PDF may be overly complex`);
                } else {
                    console.log(`ℹ️  Normal item count for text-based PDF`);
                }
                
                if (items.length > 0) {
                    console.log(`\n📝 Sample content:`);
                    items.slice(0, 5).forEach((item, idx) => {
                        console.log(`  ${idx + 1}. "${item.text}"`);
                    });
                }
                
                resolve({
                    timeout: false,
                    items: itemCount,
                    pages: pageCount,
                    sampleItems: items.slice(0, 20)
                });
                return;
            }
            
            if (item.page) {
                pageCount = Math.max(pageCount, item.page);
            }
            
            if (item.text) {
                itemCount++;
                if (items.length < 20) {  // Keep first 20 for samples
                    items.push({
                        text: item.text,
                        x: item.x,
                        y: item.y,
                        page: item.page || pageCount
                    });
                }
                
                // Progress indicator for very large PDFs
                if (itemCount % 5000 === 0) {
                    console.log(`   Processing... ${itemCount} items so far`);
                }
            }
        });
    });
}

async function testSecondPDF() {
    try {
        if (!fs.existsSync(testFile)) {
            console.log(`❌ File not found: ${testFile}`);
            return;
        }
        
        const result = await quickAnalyzePDF(testFile);
        
        console.log(`\n🎯 Recommendations:`);
        
        if (result.timeout) {
            console.log(`- PDF is extremely complex (>${result.items} items)`);
            console.log(`- Consider implementing streaming/chunked processing`);
            console.log(`- May need performance optimizations for large documents`);
        } else if (result.items === 0) {
            console.log(`- PDF appears to be image-based - OCR extraction needed`);
            console.log(`- Coordinate extraction will not work`);
        } else if (result.items > 5000) {
            console.log(`- High complexity document (${result.items} items)`);
            console.log(`- May need improved filtering and grouping algorithms`);
        } else {
            console.log(`- Normal complexity document`);
            console.log(`- Should work with current extraction methods`);
        }
        
    } catch (error) {
        console.error(`❌ Analysis failed: ${error.message}`);
    }
}

testSecondPDF();