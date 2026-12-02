import { useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Header from './components/Header.jsx';
import Footer from './components/Footer.jsx';
import WhatsAppFloat from './components/WhatsAppFloat.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import Home from './pages/Home.jsx';
import Shop from './pages/Shop.jsx';
import ProductDetail from './pages/ProductDetail.jsx';
import Cart from './pages/Cart.jsx';
import Checkout from './pages/Checkout.jsx';
import OrderSuccess from './pages/OrderSuccess.jsx';
import Track from './pages/Track.jsx';
import Account from './pages/Account.jsx';
import Wishlist from './pages/Wishlist.jsx';
import Services from './pages/Services.jsx';
import ServiceDetail from './pages/ServiceDetail.jsx';
import Blog from './pages/Blog.jsx';
import Faq from './pages/Faq.jsx';
import Policy from './pages/Policy.jsx';
import Contact from './pages/Contact.jsx';
import LandingPage from './pages/LandingPage.jsx';
import NotFound from './pages/NotFound.jsx';
import Admin from './pages/Admin.jsx';
import CustomPage from './pages/CustomPage.jsx';
import ContentPage from './pages/ContentPage.jsx';
import './styles/CheckoutTheme.css';

/** রুট বদলালে উপরে স্ক্রল */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/* প্রতিটি পেজ আলাদা ErrorBoundary-তে মোড়া।
   আগে এক পেজে ReferenceError হলে পুরো সাইট কালো হয়ে যেত —
   এখন শুধু ওই পেজটাই কারণ দেখায়, হেডার/ফুটার ঠিক থাকে। */
const P = ({ children }) => <ErrorBoundary>{children}</ErrorBoundary>;

export default function App() {
  return (
    <div className="min-h-screen flex flex-col">
      <ScrollToTop />
      <Header />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<P><Home /></P>} />
          <Route path="/shop" element={<P><Shop /></P>} />
          <Route path="/product/:slug" element={<P><ProductDetail /></P>} />
          <Route path="/cart" element={<P><Cart /></P>} />
          <Route
            path="/checkout"
            element={
              <P>
                <div className="co-page">
                  <Checkout />
                </div>
              </P>
            }
          />
          <Route path="/order-success/:code" element={<P><OrderSuccess /></P>} />
          <Route path="/track" element={<P><Track /></P>} />
          <Route path="/account" element={<P><Account /></P>} />
          <Route path="/wishlist" element={<P><Wishlist /></P>} />
          <Route path="/services" element={<P><Services /></P>} />
          <Route path="/service/:slug" element={<P><ServiceDetail /></P>} />
          <Route path="/blog" element={<P><Blog /></P>} />
          <Route path="/faq" element={<P><Faq /></P>} />
          <Route path="/policy/:slug" element={<P><Policy /></P>} />
          <Route path="/contact" element={<P><Contact /></P>} />
          <Route path="/lp/:slug" element={<P><LandingPage /></P>} />
          <Route path="/page/:slug" element={<P><CustomPage /></P>} />
          <Route path="/content/:slug" element={<P><ContentPage /></P>} />
          <Route path="/admin" element={<P><Admin /></P>} />
          <Route path="*" element={<P><NotFound /></P>} />
        </Routes>
      </main>
      <Footer />
      {/* ভাসমান WhatsApp বাটন — সব পেজে, অ্যাডমিনে নিজেই লুকিয়ে যায় */}
      <WhatsAppFloat />
    </div>
  );
}
