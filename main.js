// The websim object is globally available and does not need to be imported.

const promptInput = document.getElementById('prompt-input');
const generateBtn = document.getElementById('generate-btn');
const loader = document.getElementById('loader');
const canvas = document.getElementById('phone-canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

generateBtn.addEventListener('click', generatePhone);
promptInput.addEventListener('keyup', (e) => {
    if (e.key === 'Enter') {
        generatePhone();
    }
});

function setLoading(isLoading) {
    generateBtn.disabled = isLoading;
    promptInput.disabled = isLoading;
    if (isLoading) {
        loader.classList.remove('hidden');
    } else {
        loader.classList.add('hidden');
    }
}

async function generatePhone() {
    const userPrompt = promptInput.value.trim();
    if (!userPrompt) {
        alert('Please enter a description for the phone.');
        return;
    }

    setLoading(true);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // A specific, vibrant pink is used to make detection easier and more reliable.
    const fullPrompt = `A front-facing close-up of ${userPrompt}, smartphone, with a solid bright fuchsia pink (#FF00FF) screen, on a transparent background, studio lighting, photorealistic.`;

    try {
        const result = await websim.imageGen({
            prompt: fullPrompt,
            transparent: true,
            width: 512,
            height: 768,
            aspect_ratio: "2:3"
        });
        processImage(result.url);
    } catch (error) {
        console.error('Error generating image:', error);
        alert('Failed to generate image. Please try again.');
        setLoading(false);
    }
}

function processImage(imageUrl) {
    const img = new Image();
    img.crossOrigin = "Anonymous"; // Required for loading images from other domains into canvas
    img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);

        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        const originalData = new Uint8ClampedArray(data); // Create a copy for source pixels

        // Get the color of the center pixel as the target "pink"
        const centerX = Math.floor(canvas.width / 2);
        const centerY = Math.floor(canvas.height / 2);
        const centerIndex = (centerY * canvas.width + centerX) * 4;
        const targetColor = {
            r: data[centerIndex],
            g: data[centerIndex + 1],
            b: data[centerIndex + 2]
        };

        const colorThreshold = 80; // How similar colors can be to be replaced

        const pinkPixels = [];
        for (let i = 0; i < data.length; i += 4) {
            const currentColor = { r: data[i], g: data[i+1], b: data[i+2] };
            const distance = colorDistance(currentColor, targetColor);
            if (distance < colorThreshold) {
                pinkPixels.push(i);
            }
        }

        for (const i of pinkPixels) {
            const x = (i / 4) % canvas.width;
            const y = Math.floor((i / 4) / canvas.width);
            
            const neighborColor = findNonPinkNeighbor(x, y, originalData, canvas.width, canvas.height, targetColor, colorThreshold);

            if (neighborColor) {
                data[i] = neighborColor.r;
                data[i + 1] = neighborColor.g;
                data[i + 2] = neighborColor.b;
                data[i + 3] = neighborColor.a;
            } else {
                // Fallback for isolated pink pixels (e.g., turn black)
                data[i] = 0;
                data[i + 1] = 0;
                data[i + 2] = 0;
            }
        }

        ctx.putImageData(imageData, 0, 0);
        
        setLoading(false);
    };
    img.onerror = () => {
        alert('Failed to load the generated image.');
        setLoading(false);
    };
    img.src = imageUrl;
}

function findNonPinkNeighbor(x, y, sourceData, width, height, targetColor, threshold) {
    const neighbors = [
        [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1], // Cardinal
        [x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1] // Diagonal
    ];

    for (const [nx, ny] of neighbors) {
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            const nIndex = (ny * width + nx) * 4;
            const nColor = {
                r: sourceData[nIndex],
                g: sourceData[nIndex + 1],
                b: sourceData[nIndex + 2]
            };

            if (colorDistance(nColor, targetColor) >= threshold) {
                return { ...nColor, a: sourceData[nIndex + 3] };
            }
        }
    }
    return null; // No non-pink neighbor found
}

function colorDistance(c1, c2) {
    const rmean = (c1.r + c2.r) / 2;
    const r = c1.r - c2.r;
    const g = c1.g - c2.g;
    const b = c1.b - c2.b;
    return Math.sqrt((((512 + rmean) * r * r) >> 8) + 4 * g * g + (((767 - rmean) * b * b) >> 8));
}