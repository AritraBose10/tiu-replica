import { motion } from 'framer-motion';
import MerittoWidget from '../MerittoWidget';


const AdmissionsForm = () => {
 return (
 <section className="py-24 px-4 bg-[#0a0a0f] relative overflow-hidden flex items-center justify-center min-h-screen">
 <div className="container mx-auto max-w-6xl grid md:grid-cols-2 gap-12 items-center relative z-10">
 {/* Left Text */}
 <div>
 <h2 className="text-5xl md:text-7xl font-bold text-white mb-6">
 Ready to <br />
 <span className="text-transparent bg-clip-text bg-gradient-to-r from-red-500 to-orange-500">
 Apply?
 </span>
 </h2>
 <p className="text-xl text-gray-400 mb-8 max-w-md">
 Seats are limited and programs are in high demand. Apply early to secure your
 preferred program and scholarship consideration.
 </p>

 <div className="flex flex-col gap-3 mb-8">
 <a
 href="https://wa.me/916292233351?text=Hi%2C%20I%20want%20the%20SoF%20course%20brochure"
 target="_blank"
 rel="noopener noreferrer"
 className="flex items-center gap-3 px-6 py-4 rounded-2xl bg-green-500/10 border border-green-500/20 text-green-400 font-semibold hover:bg-green-500/20 transition-all"
 >
 📱 Get Course List &amp; Brochure on WhatsApp
 </a>
 <a
 href="#"
 className="flex items-center gap-3 px-6 py-4 rounded-2xl bg-white/5 border border-white/10 text-white font-semibold hover:bg-white/10 transition-all"
 >
 📞 Book a 10-Minute Counselling Call
 </a>
 </div>

 <div className="flex gap-4">
 <div className="p-4 rounded-2xl bg-white/5 backdrop-blur-sm border border-white/10">
 <h4 className="text-2xl font-bold text-red-500">2027</h4>
 <p className="text-sm text-gray-500">Intake Open</p>
 </div>
 <div className="p-4 rounded-2xl bg-white/5 backdrop-blur-sm border border-white/10">
 <h4 className="text-2xl font-bold text-white">Rolling</h4>
 <p className="text-sm text-gray-500">Admissions</p>
 </div>
 </div>
 </div>

 {/* Right: EE Form Widget */}
 <motion.div
 initial={{ opacity: 0, x: 40 }}
 whileInView={{ opacity: 1, x: 0 }}
 viewport={{ once: true }}
 transition={{ duration: 0.7 }}
 >
 <MerittoWidget placement="apply-page-form" />
 </motion.div>
 </div>
 </section>
 );
};

export default AdmissionsForm;
