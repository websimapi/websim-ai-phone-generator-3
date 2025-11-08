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
        
        const centerX = Math.floor(canvas.width / 2);
        const centerY = Math.floor(canvas.height / 2);
        const centerIndex = (centerY * canvas.width + centerX) * 4;
        const targetColor = {
            r: data[centerIndex],
            g: data[centerIndex + 1],
            b: data[centerIndex + 2]
        };

        const colorThreshold = 80;

        const isPink = (i) => {
            const c = { r: data[i], g: data[i+1], b: data[i+2] };
            return colorDistance(c, targetColor) < colorThreshold;
        };
        
        // Find all pink pixels that are part of the main screen using flood fill
        const screenPixels = new Set();
        const q = [centerIndex];
        screenPixels.add(centerIndex);

        while (q.length > 0) {
            const i = q.shift();
            const x = (i / 4) % canvas.width;
            const y = Math.floor((i / 4) / canvas.width);

            const neighbors = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
            for (const [nx, ny] of neighbors) {
                if (nx >= 0 && nx < canvas.width && ny >= 0 && ny < canvas.height) {
                    const nIndex = (ny * canvas.width + nx) * 4;
                    if (!screenPixels.has(nIndex) && isPink(nIndex)) {
                        screenPixels.add(nIndex);
                        q.push(nIndex);
                    }
                }
            }
        }
        
        const screenBorderPixels = new Set();
        // Identify screen border pixels
        for (const i of screenPixels) {
            const x = (i / 4) % canvas.width;
            const y = Math.floor((i / 4) / canvas.width);
            const neighbors = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
            let isBorder = false;
            for (const [nx, ny] of neighbors) {
                 if (nx >= 0 && nx < canvas.width && ny >= 0 && ny < canvas.height) {
                    const nIndex = (ny * canvas.width + nx) * 4;
                    if (!screenPixels.has(nIndex)) {
                        isBorder = true;
                        break;
                    }
                }
            }
            if(isBorder) screenBorderPixels.add(i);
        }

        const originalData = new Uint8ClampedArray(data); // Copy for sampling non-pink neighbors

        // First pass: Replace border pixels with average of non-pink neighbors
        for (const i of screenBorderPixels) {
            const x = (i / 4) % canvas.width;
            const y = Math.floor((i / 4) / canvas.width);
            const avgColor = getAverageNeighborColor(x, y, originalData, canvas.width, canvas.height, (idx) => !screenPixels.has(idx));
            if (avgColor) {
                data[i] = avgColor.r;
                data[i + 1] = avgColor.g;
                data[i + 2] = avgColor.b;
                data[i + 3] = avgColor.a;
            } else { // Fallback for isolated pixels
                data[i] = data[i+1] = data[i+2] = 0;
            }
        }
        
        // Second pass: Fill the interior of the screen
        for (const i of screenPixels) {
            if (screenBorderPixels.has(i)) continue; // Skip already-colored border
             const x = (i / 4) % canvas.width;
             const y = Math.floor((i / 4) / canvas.width);
             // Use original data for sampling to avoid cascading changes
             const neighborColor = findNonPinkNeighbor(x, y, originalData, canvas.width, canvas.height, (idx) => screenPixels.has(idx));
             if (neighborColor) {
                data[i] = neighborColor.r;
                data[i+1] = neighborColor.g;
                data[i+2] = neighborColor.b;
             } else {
                 data[i] = data[i+1] = data[i+2] = 0; // Black fallback
             }
        }

        // Third pass: Clean up any other pink pixels (artifacts)
        for (let i = 0; i < data.length; i += 4) {
            if (!screenPixels.has(i) && isPink(i)) {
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

function findNonPinkNeighbor(x, y, sourceData, width, height, isPinkPixel) {
    // Check cardinal directions first, then diagonals
    const neighbors = [
        [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1],
        [x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1]
    ];

    for (const [nx, ny] of neighbors) {
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            const nIndex = (ny * width + nx) * 4;
            if (!isPinkPixel(nIndex)) {
                return {
                    r: sourceData[nIndex],
                    g: sourceData[nIndex + 1],
                    b: sourceData[nIndex + 2],
                    a: sourceData[nIndex + 3]
                };
            }
        }
    }
    return null; // No non-pink neighbor found
}

function getAverageNeighborColor(x, y, sourceData, width, height, isNonPinkPixel) {
    const nonPinkNeighbors = [];
    const neighbors = [
        [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1],
        [x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1]
    ];

    for (const [nx, ny] of neighbors) {
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            const nIndex = (ny * width + nx) * 4;
            if (isNonPinkPixel(nIndex)) {
                nonPinkNeighbors.push({
                    r: sourceData[nIndex],
                    g: sourceData[nIndex + 1],
                    b: sourceData[nIndex + 2],
                    a: sourceData[nIndex + 3]
                });
            }
        }
    }

    if (nonPinkNeighbors.length === 0) return null;

    const total = nonPinkNeighbors.reduce((acc, c) => {
        acc.r += c.r;
        acc.g += c.g;
        acc.b += c.b;
        acc.a += c.a;
        return acc;
    }, { r: 0, g: 0, b: 0, a: 0 });
    
    return {
        r: Math.round(total.r / nonPinkNeighbors.length),
        g: Math.round(total.g / nonPinkNeighbors.length),
        b: Math.round(total.b / nonPinkNeighbors.length),
        a: Math.round(total.a / nonPinkNeighbors.length)
    };
}


function colorDistance(c1, c2) {
    const rmean = (c1.r + c2.r) / 2;
    const r = c1.r - c2.r;
    const g = c1.g - c2.g;
    const b = c1.b - c2.b;
    return Math.sqrt((((512 + rmean) * r * r) >> 8) + 4 * g * g + (((767 - rmean) * b * b) >> 8));
}