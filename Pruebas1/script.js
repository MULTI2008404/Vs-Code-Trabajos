

const canvas =
            document.getElementById("miCanvas");

        const ctx = canvas.getContext("2d");

        let x = 50;
        let y = 200;

        function animar() {

            // 1. Borrar el fotograma anterior

            ctx.clearRect(
                0,
                0,
                canvas.width,
                canvas.height
            );

            // 2. Modificar la posición

            x = x + 2;

            // 3. Dibujar el objeto

            ctx.beginPath();

            ctx.arc(
                x,
                y,
                30,
                0,
                Math.PI * 2
            );

            ctx.fillStyle = "#38bdf8";
            ctx.fill();

            // 4. Solicitar el siguiente fotograma

            requestAnimationFrame(animar);

        }

        animar();