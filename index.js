// Export n8n node classes for package discovery
module.exports = {
	nodes: [
		'dist/nodes/PdfToCsv/PdfToCsv.node.js'
	],
	credentials: [
		'dist/credentials/PdfToCsvApi.credentials.js'
	]
};