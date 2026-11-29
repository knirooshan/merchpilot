import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import { useSelector } from "react-redux";
import POSProductGrid from "../components/POSProductGrid";
import POSCart from "../components/POSCart";
import CustomerForm from "../components/CustomerForm";
import {
  searchCustomersApi,
  fetchCustomerByIdApi,
  formatCustomerOption,
} from "../utils/selectHelpers";
import {
  invalidateOnOrderMutation,
  invalidateOnCustomerMutation,
} from "../lib/queryInvalidation";
import toast from "react-hot-toast";

const POS = () => {
  const queryClient = useQueryClient();
  const { user } = useSelector((state) => state.auth);
  const { data: settings } = useSelector((state) => state.settings);
  const [selectedCustomerOpt, setSelectedCustomerOpt] = useState({
    value: "0000-0000-0001",
    label: "Walk-in Customer",
    subtext: "Default counter customer",
  });
  const [cart, setCart] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState("0000-0000-0001");
  const [discount, setDiscount] = useState(0);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("Cash");

  const { data: productsData, isLoading: loading } = useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.PRODUCTS);
      return Array.isArray(res.data) ? res.data : res.data?.data || [];
    },
  });
  const products = productsData || [];

  const addToCart = (product) => {
    const existingItemIndex = cart.findIndex(
      (item) => item.product === product._id
    );
    if (existingItemIndex > -1) {
      const newCart = [...cart];
      newCart[existingItemIndex].quantity += 1;
      setCart(newCart);
    } else {
      setCart([
        ...cart,
        {
          product: product._id,
          name: product.name,
          price: product.price,
          quantity: 1,
        },
      ]);
    }
  };

  const removeFromCart = (index) => {
    const newCart = cart.filter((_, i) => i !== index);
    setCart(newCart);
  };

  const updateQuantity = (index, quantity) => {
    const newCart = [...cart];
    newCart[index].quantity = quantity;
    setCart(newCart);
  };

  const calculateTotals = () => {
    const subtotal = cart.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );
    const taxRate = settings?.tax?.rate || 0;
    const taxableBase = Math.max(0, subtotal - (Number(discount) || 0));
    const tax = taxableBase * (taxRate / 100);
    const total = taxableBase + tax;
    return { subtotal, tax, total };
  };

  const checkoutMutation = useMutation({
    mutationFn: async ({
      orderData,
      invoiceItems,
      subtotal,
      tax,
      discount,
      total,
      paymentMethod,
    }) => {
      const orderRes = await apiClient.post(ENDPOINTS.ORDERS, orderData);
      const invoiceData = {
        customer: orderRes.data.customer?._id || orderRes.data.customer,
        items: invoiceItems,
        subtotal,
        tax,
        discount,
        total,
        status: "paid",
        paymentMethod: paymentMethod,
        dueDate: new Date(),
      };
      const invoiceRes = await apiClient.post(ENDPOINTS.INVOICES, invoiceData);

      if (orderRes.data?._id && invoiceRes.data?._id) {
        await apiClient.put(`${ENDPOINTS.ORDERS}/${orderRes.data._id}`, {
          invoice: invoiceRes.data._id,
        });
      }
      return { order: orderRes.data, invoice: invoiceRes.data };
    },
    onSuccess: () => {
      invalidateOnOrderMutation(queryClient, { includeSyncEntities: true });
      toast.success("Order completed successfully!");
      setCart([]);
      setDiscount(0);
      setSelectedCustomer("0000-0000-0001");
      setSelectedCustomerOpt({
        value: "0000-0000-0001",
        label: "Walk-in Customer",
        subtext: "Default counter customer",
      });
    },
    onError: (error) => {
      console.error("Error processing checkout:", error);
      toast.error(error.response?.data?.message || "Error processing checkout");
    },
  });

  const createCustomerMutation = useMutation({
    mutationFn: async (customerData) => {
      const { data } = await apiClient.post(ENDPOINTS.CUSTOMERS, customerData);
      return data;
    },
    onSuccess: (data) => {
      invalidateOnCustomerMutation(queryClient);
      const opt = formatCustomerOption(data);
      setSelectedCustomerOpt(opt);
      setSelectedCustomer(data._id);
      setShowCustomerModal(false);
      toast.success("Customer created successfully");
    },
    onError: (error) => {
      console.error("Error creating customer:", error);
      toast.error("Error creating customer");
    },
  });

  const handleCheckout = () => {
    if (cart.length === 0 || checkoutMutation.isPending) return;
    const { subtotal, tax, total } = calculateTotals();

    const isWalkIn =
      !selectedCustomer || selectedCustomer === "0000-0000-0001";
    const customerId = isWalkIn ? "walk-in" : selectedCustomer;
    const selectedCustomerData = !isWalkIn
      ? selectedCustomerOpt?.customer || null
      : null;

    const orderData = {
      orderNumber: `POS-${Date.now()}`,
      customer: customerId,
      customerInfo: {
        firstName: selectedCustomerData?.firstName || (isWalkIn ? "Walk-in" : ""),
        lastName:
          selectedCustomerData?.lastName ||
          selectedCustomerData?.billing?.company ||
          (isWalkIn ? "Customer" : ""),
        email: selectedCustomerData?.email || "",
        phone: selectedCustomerData?.billing?.phone || "",
        taxNumber: selectedCustomerData?.taxNumber || "",
      },
      items: cart.map((item) => ({
        productId: item.product,
        name: item.name,
        quantity: item.quantity,
        price: item.price,
        total: item.price * item.quantity,
      })),
      subtotal,
      tax,
      discount,
      total,
      status: "completed",
      paymentMethod: paymentMethod,
      paymentMethodTitle: `${paymentMethod} Payment`,
      dateCreated: new Date(),
      datePaid: new Date(),
      dateCompleted: new Date(),
    };

    const invoiceItems = cart.map((item) => ({
      product: item.product,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      total: item.price * item.quantity,
    }));

    checkoutMutation.mutate({
      orderData,
      invoiceItems,
      subtotal,
      tax,
      discount,
      total,
      paymentMethod,
    });
  };

  const handleSaveCustomer = (customerData) => {
    createCustomerMutation.mutate(customerData);
  };

  const { subtotal, tax, total } = calculateTotals();

  if (loading) return <div className="text-white">Loading POS...</div>;

  return (
    <div className="flex h-[calc(100vh-100px)] gap-6">
      {/* Left Side: Product Grid */}
      <div className="flex-1 overflow-hidden">
        <POSProductGrid products={products} onAddToCart={addToCart} />
      </div>
      {/* Right Side: Cart */}
      <div className="w-96">
        <POSCart
          cart={cart}
          onRemoveFromCart={removeFromCart}
          onUpdateQuantity={updateQuantity}
          onCheckout={handleCheckout}
          selectedCustomer={selectedCustomer}
          selectedCustomerOpt={selectedCustomerOpt}
          loadCustomerOptions={(q) => searchCustomersApi(user.token, q, 10)}
          fetchCustomerById={(id) => fetchCustomerByIdApi(user.token, id)}
          onSelectCustomer={(val, opt) => {
            setSelectedCustomer(val);
            if (opt) setSelectedCustomerOpt(opt);
          }}
          onAddCustomer={() => setShowCustomerModal(true)}
          total={total}
          subtotal={subtotal}
          tax={tax}
          discount={discount}
          setDiscount={setDiscount}
          paymentMethod={paymentMethod}
          onPaymentMethodChange={setPaymentMethod}
          settings={settings}
        />
      </div>

      {showCustomerModal && (
        <CustomerForm
          onClose={() => setShowCustomerModal(false)}
          onSave={handleSaveCustomer}
        />
      )}
    </div>
  );
};

export default POS;
