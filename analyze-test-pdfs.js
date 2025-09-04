// Test script to analyze the PDF extraction issues
const fs = require('fs');
const path = require('path');
const pdfreader = require('pdfreader');

console.log('🔍 Analyzing Test PDFs for Extraction Issues...\n');

const testFiles = [
    '/mnt/c/users/jie/desktop/PDFtoCSV/Test/getjobid28351.pdf',
    '/mnt/c/users/jie/desktop/PDFtoCSV/Test/testDOC.pdf'
];

async function analyzePDF(filePath) {
    console.log(`\n📄 Analyzing: ${path.basename(filePath)}`);
    console.log('=' .repeat(50));
    
    const pdfBuffer = fs.readFileSync(filePath);
    console.log(`File size: ${pdfBuffer.length} bytes`);
    
    return new Promise((resolve, reject) => {
        const items = [];
        let pageCount = 0;
        let currentPage = 0;
        
        new pdfreader.PdfReader().parseBuffer(pdfBuffer, (err, item) => {
            if (err) {
                reject(err);
                return;
            }
            
            if (!item) {
                // End of file
                console.log(`\n📊 Analysis Results:`);
                console.log(`- Total pages: ${currentPage}`);
                console.log(`- Total text items extracted: ${items.length}`);
                console.log(`- Text density: ${(items.length / Math.max(currentPage, 1)).toFixed(1)} items/page`);
                
                // Show coordinate distribution
                if (items.length > 0) {
                    const xCoords = items.map(i => i.x).sort((a, b) => a - b);
                    const yCoords = items.map(i => i.y).sort((a, b) => a - b);
                    
                    console.log(`- X coordinate range: ${xCoords[0].toFixed(1)} - ${xCoords[xCoords.length-1].toFixed(1)}`);
                    console.log(`- Y coordinate range: ${yCoords[0].toFixed(1)} - ${yCoords[yCoords.length-1].toFixed(1)}`);
                    
                    // Show unique X positions (potential columns)
                    const uniqueXs = [...new Set(xCoords.map(x => Math.round(x)))].sort((a,b) => a-b);
                    console.log(`- Unique X positions (columns): ${uniqueXs.slice(0, 10).join(', ')}${uniqueXs.length > 10 ? '...' : ''}`);
                    
                    // Show unique Y positions (potential rows)
                    const uniqueYs = [...new Set(yCoords.map(y => Math.round(y)))].sort((a,b) => b-a);
                    console.log(`- Unique Y positions (rows): ${uniqueYs.slice(0, 10).join(', ')}${uniqueYs.length > 10 ? '...' : ''}`);
                    
                    // Sample text content
                    console.log(`\n📝 Sample Text Content (first 10 items):`);
                    items.slice(0, 10).forEach((item, idx) => {
                        console.log(`  ${idx + 1}. (${item.x.toFixed(1)}, ${item.y.toFixed(1)}): "${item.text}"`);
                    });
                    
                    // Show text length distribution
                    const textLengths = items.map(i => i.text.length);
                    const avgLength = textLengths.reduce((a, b) => a + b, 0) / textLengths.length;
                    console.log(`\n📏 Text Analysis:`);
                    console.log(`- Average text length: ${avgLength.toFixed(1)} characters`);
                    console.log(`- Single character items: ${textLengths.filter(l => l === 1).length}`);
                    console.log(`- Empty/whitespace items: ${items.filter(i => i.text.trim() === '').length}`);
                    
                    resolve({
                        items: items.length,
                        pages: currentPage,
                        sampleItems: items.slice(0, 20)
                    });
                } else {
                    console.log('❌ No text items found!');
                    resolve({ items: 0, pages: currentPage, sampleItems: [] });
                }
                return;
            }
            
            if (item.page) {
                currentPage = item.page;
                pageCount = Math.max(pageCount, currentPage);
            }
            
            if (item.text) {
                items.push({
                    x: Math.round(item.x * 10) / 10,
                    y: Math.round(item.y * 10) / 10,
                    text: item.text,
                    page: currentPage
                });
            }
        });
    });
}

async function runAnalysis() {
    try {
        for (const filePath of testFiles) {
            if (fs.existsSync(filePath)) {
                await analyzePDF(filePath);
            } else {
                console.log(`❌ File not found: ${filePath}`);
            }
        }
        
        console.log('\n🔍 Analysis Complete!');
        console.log('\nNext steps:');
        console.log('1. Check if coordinate-based extraction is finding proper table structure');
        console.log('2. Verify if OCR is needed for image-based content');
        console.log('3. Analyze table detection and column/row grouping logic');
        
    } catch (error) {
        console.error('Analysis failed:', error);
    }
}

runAnalysis();