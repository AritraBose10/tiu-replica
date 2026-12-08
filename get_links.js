import { createClient } from '@sanity/client';

const sanityClient = createClient({
    projectId: 'tqbzon1l',
    dataset: 'production',
    apiVersion: '2024-01-01',
    useCdn: false,
    token: process.env.VITE_SANITY_API_TOKEN
});

async function run() {
    try {
        console.log("Fetching images...");
        const result = await sanityClient.fetch('*[_type == "sanity.imageAsset"]{url, originalFilename}');
        console.log("Success! Found " + result.length + " assets.");
        console.log(result.slice(0, 3));
    } catch (e) {
        console.error("Error:", e.message);
    }
}
run();
